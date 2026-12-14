"""Authenticated, persistent avatar management.

Avatars and their asset metadata are stored in the database and scoped to the
signed-in user. Asset bytes remain under the local upload directory; R2 is
currently used only for ordinary image uploads.
"""

from __future__ import annotations

import logging
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from api.auth import get_current_user
from api.db import get_db
from api.images import sanitize_image
from api.models import Avatar as AvatarRecord
from api.models import AvatarAsset as AvatarAssetRecord
from api.models import User
from api.routes.upload import UPLOAD_DIR
from api.upload_utils import read_upload_to_temp

logger = logging.getLogger(__name__)

router = APIRouter()

AVATAR_DIR = (UPLOAD_DIR / "avatars").resolve()
AVATAR_DIR.mkdir(parents=True, exist_ok=True)

MAX_ASSET_BYTES = 25 * 1024 * 1024
MESH_EXTENSIONS = {".obj", ".ply", ".glb", ".gltf", ".fbx"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
IMAGE_MIME_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
}
MESH_MIME_TYPES = {
    ".obj": "model/obj",
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
}
ASSET_TYPE_PREFIXES = {
    "mesh": "mesh",
    "texture": "texture",
    "garment": "garment",
}


def _avatar_asset_path(filename: str) -> Optional[Path]:
    """Resolve an avatar asset name under AVATAR_DIR, or return None."""
    # Stored asset names never contain backslashes; reject them so Windows-style
    # traversal is rejected consistently on POSIX as well.
    if not filename or "\\" in filename:
        return None
    try:
        candidate = (AVATAR_DIR / filename).resolve()
    except (OSError, ValueError):
        return None
    if candidate == AVATAR_DIR or not candidate.is_relative_to(AVATAR_DIR):
        return None
    return candidate


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class AvatarMeasurements(BaseModel):
    """Body measurements used to scale the procedural avatar."""

    bust: float
    waist: float
    hips: float
    height: float
    shoulderWidth: float
    chestDepth: float
    neckCircumference: Optional[float] = None
    armLength: Optional[float] = None
    inseam: Optional[float] = None


class AvatarCreateRequest(BaseModel):
    name: str = Field(default="New Avatar", max_length=120)
    measurements: AvatarMeasurements


class AvatarAssetOut(BaseModel):
    filename: str
    mime_type: str
    size: int
    uploaded_at: str
    generated: bool = False


class AvatarResponse(BaseModel):
    status: str
    avatarId: str
    measurements: dict
    requiresUpload: bool
    estimatedAt: str


def _owned_avatar(db: Session, avatar_id: str, user: User) -> AvatarRecord:
    avatar = db.scalar(
        select(AvatarRecord).where(
            AvatarRecord.id == avatar_id,
            AvatarRecord.user_id == user.id,
        )
    )
    if avatar is None:
        raise HTTPException(status_code=404, detail="Avatar not found")
    return avatar


def _asset_out(asset: AvatarAssetRecord) -> AvatarAssetOut:
    return AvatarAssetOut(
        filename=asset.filename,
        mime_type=asset.mime_type,
        size=asset.size,
        uploaded_at=asset.uploaded_at,
        generated=asset.generated,
    )


@router.post("/create", response_model=AvatarResponse)
def create_avatar(
    payload: AvatarCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create an avatar from body measurements for the signed-in user."""
    avatar_id = f"avatar_{uuid.uuid4().hex[:8]}"
    created_at = utc_now()
    avatar = AvatarRecord(
        id=avatar_id,
        user_id=user.id,
        name=payload.name,
        measurements=payload.measurements.model_dump(),
        status="created",
        created_at=created_at,
    )
    db.add(avatar)
    db.commit()
    return AvatarResponse(
        status="created",
        avatarId=avatar_id,
        measurements=avatar.measurements,
        requiresUpload=True,
        estimatedAt=created_at,
    )


@router.get("")
def list_avatars(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List the signed-in user's avatars."""
    avatars = db.scalars(
        select(AvatarRecord)
        .where(AvatarRecord.user_id == user.id)
        .order_by(AvatarRecord.created_at.desc())
    ).all()
    return {
        "avatars": [
            {
                "id": avatar.id,
                "name": avatar.name,
                "status": avatar.status,
                "created_at": avatar.created_at,
            }
            for avatar in avatars
        ]
    }


@router.get("/{avatar_id}")
def get_avatar(
    avatar_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get an avatar owned by the signed-in user."""
    avatar = _owned_avatar(db, avatar_id, user)
    return {
        "avatarId": avatar.id,
        "name": avatar.name,
        "measurements": avatar.measurements,
        "created_at": avatar.created_at,
        "assets": [_asset_out(asset).model_dump() for asset in avatar.assets],
    }


@router.delete("/{avatar_id}")
def delete_avatar(
    avatar_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete an avatar and its asset files."""
    avatar = _owned_avatar(db, avatar_id, user)

    for asset in list(avatar.assets):
        asset_path = _avatar_asset_path(asset.filename)
        if asset_path is not None and asset_path.is_file():
            try:
                asset_path.unlink()
            except OSError:
                logger.exception("Failed to remove avatar asset %s", asset.filename)

    db.delete(avatar)
    db.commit()
    return {"status": "deleted", "avatarId": avatar_id}


@router.put("/{avatar_id}/upload")
async def upload_avatar_assets(
    avatar_id: str,
    file: UploadFile = File(...),
    asset_type: str = Form("mesh"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Upload a mesh or texture belonging to the signed-in user's avatar."""
    if asset_type not in ASSET_TYPE_PREFIXES:
        raise HTTPException(
            status_code=400,
            detail=(
                "asset_type must be one of: "
                f"{', '.join(sorted(ASSET_TYPE_PREFIXES))}."
            ),
        )

    avatar = _owned_avatar(db, avatar_id, user)
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")

    suffix = os.path.splitext(os.path.basename(file.filename))[1].lower()
    if asset_type == "mesh":
        if suffix not in MESH_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Mesh must be one of {sorted(MESH_EXTENSIONS)}.",
            )
        stored_mime_type = MESH_MIME_TYPES.get(
            suffix, "application/octet-stream"
        )
    else:
        if suffix not in IMAGE_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Texture/garment must be one of {sorted(IMAGE_EXTENSIONS)}.",
            )
        stored_mime_type = IMAGE_MIME_TYPES[suffix]

    temp_path, size = await read_upload_to_temp(
        file,
        max_bytes=MAX_ASSET_BYTES,
        temp_dir=AVATAR_DIR,
        field_name="Asset",
        limit_label="25 MB",
    )

    # Validate and re-encode texture/garment images so client-supplied metadata
    # and content types are never stored or served.
    if asset_type != "mesh":
        try:
            content = await run_in_threadpool(
                sanitize_image, temp_path, stored_mime_type
            )
            await run_in_threadpool(temp_path.write_bytes, content)
        except HTTPException:
            temp_path.unlink(missing_ok=True)
            raise
        except OSError as exc:
            temp_path.unlink(missing_ok=True)
            logger.exception("Failed to sanitize avatar asset %s", file.filename)
            raise HTTPException(
                status_code=500,
                detail="Failed to save file.",
            ) from exc
        size = len(content)

    safe_stem = re.sub(
        r"[^A-Za-z0-9._-]+",
        "_",
        os.path.splitext(os.path.basename(file.filename))[0],
    )[:60]
    safe_avatar_id = re.sub(r"[^A-Za-z0-9_-]+", "_", avatar_id)[:40]
    prefix = ASSET_TYPE_PREFIXES[asset_type]
    filename = (
        f"{prefix}_{safe_avatar_id}_{uuid.uuid4().hex[:8]}_"
        f"{safe_stem or 'asset'}{suffix}"
    )
    file_path = _avatar_asset_path(filename)
    if file_path is None:
        temp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Invalid avatar asset path")

    try:
        os.replace(temp_path, file_path)
    except OSError as exc:
        temp_path.unlink(missing_ok=True)
        logger.exception("Failed to store avatar asset %s", filename)
        raise HTTPException(
            status_code=500,
            detail="Failed to save file.",
        ) from exc

    asset = AvatarAssetRecord(
        avatar_id=avatar.id,
        filename=filename,
        mime_type=stored_mime_type,
        size=size,
        uploaded_at=utc_now(),
        generated=False,
    )
    db.add(asset)
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        file_path.unlink(missing_ok=True)
        logger.exception("Failed to record avatar asset %s", filename)
        raise HTTPException(
            status_code=500,
            detail="Failed to save asset metadata.",
        ) from exc

    return {
        "avatarId": avatar_id,
        "filename": filename,
        "type": asset_type,
        "size": size,
        "status": "uploaded",
    }


@router.post("/{avatar_id}/generate-mesh")
def generate_avatar_mesh(
    avatar_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Generate a procedural placeholder OBJ mesh scaled to the avatar."""
    avatar = _owned_avatar(db, avatar_id, user)

    mesh_filename = f"mesh_{avatar_id}.obj"
    mesh_path = _avatar_asset_path(mesh_filename)
    if mesh_path is None:
        raise HTTPException(status_code=500, detail="Invalid avatar mesh path")
    mesh_content = generate_procedural_mesh(avatar.measurements)

    try:
        mesh_path.write_bytes(mesh_content.encode("utf-8"))
    except OSError as exc:
        logger.exception("Failed to write avatar mesh %s", mesh_filename)
        raise HTTPException(status_code=500, detail="Failed to save mesh.") from exc

    asset = db.scalar(
        select(AvatarAssetRecord).where(
            AvatarAssetRecord.avatar_id == avatar.id,
            AvatarAssetRecord.filename == mesh_filename,
        )
    )
    if asset is None:
        asset = AvatarAssetRecord(
            avatar_id=avatar.id,
            filename=mesh_filename,
            mime_type="model/obj",
            size=len(mesh_content.encode("utf-8")),
            uploaded_at=utc_now(),
            generated=True,
        )
        db.add(asset)
    else:
        asset.size = len(mesh_content.encode("utf-8"))
        asset.uploaded_at = utc_now()
        asset.generated = True

    avatar.status = "mesh_generated"
    db.commit()

    return {
        "avatarId": avatar_id,
        "mesh": mesh_filename,
        "format": "OBJ",
        "status": "generated",
        "note": "Procedural placeholder box scaled by measurements; not a body reconstruction.",
    }


def generate_procedural_mesh(measurements: dict) -> str:
    """
    Generate a simple OBJ box whose dimensions follow the avatar measurements.

    This intentionally remains a placeholder. Real body reconstruction would
    require a dedicated mesh model (for example TripoSR or SMPL fitting).
    """
    height_m = max(0.5, float(measurements.get("height", 170)) / 100.0)
    half_width = max(0.1, float(measurements.get("shoulderWidth", 40)) / 200.0)
    half_depth = max(0.05, float(measurements.get("chestDepth", 20)) / 200.0)

    vertices = [
        (-half_width, -half_depth, 0.0),
        (half_width, -half_depth, 0.0),
        (half_width, half_depth, 0.0),
        (-half_width, half_depth, 0.0),
        (-half_width, -half_depth, height_m),
        (half_width, -half_depth, height_m),
        (half_width, half_depth, height_m),
        (-half_width, half_depth, height_m),
    ]
    lines = ["o Avatar"]
    lines.extend(f"v {x:.4f} {y:.4f} {z:.4f}" for x, y, z in vertices)
    lines.extend(
        [
            "f 1 2 3 4",
            "f 5 8 7 6",
            "f 1 5 6 2",
            "f 2 6 7 3",
            "f 3 7 8 4",
            "f 4 8 5 1",
        ]
    )
    return "\n".join(lines) + "\n"
