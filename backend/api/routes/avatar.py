"""
Avatar management routes.

Handles:
- Creating avatars from body measurements
- Uploading 3D assets (meshes, textures)
- Generating a procedural placeholder mesh

The registry is in-memory: this is a local development backend, not a
persistent account system.
"""

from __future__ import annotations

import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel

from api.routes.upload import UPLOAD_DIR

router = APIRouter()

AVATAR_DIR = (UPLOAD_DIR / "avatars").resolve()
AVATAR_DIR.mkdir(parents=True, exist_ok=True)

MAX_ASSET_BYTES = 25 * 1024 * 1024
MAX_ASSET_BYTES_CHUNK = 1024 * 1024  # Read in 1 MiB chunks for streaming validation
MESH_EXTENSIONS = {".obj", ".ply", ".glb", ".gltf", ".fbx"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}

# Only these values may prefix a stored asset filename. The prefix is chosen
# from this map, never interpolated from client input.
ASSET_TYPE_PREFIXES = {
    "mesh": "mesh",
    "texture": "texture",
    "garment": "garment",
}

# In-memory registry: avatar_id -> avatar data. Not durable across restarts.
avatar_registry: dict[str, dict] = {}


def _avatar_asset_path(filename: str) -> Optional[Path]:
    """Resolve an avatar asset name under AVATAR_DIR, or return None."""
    if not filename:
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
    name: str = "New Avatar"
    measurements: AvatarMeasurements


class AvatarAsset(BaseModel):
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


@router.post("/create", response_model=AvatarResponse)
async def create_avatar(payload: AvatarCreateRequest):
    """Create an avatar from body measurements."""
    avatar_id = f"avatar_{uuid.uuid4().hex[:8]}"
    created_at = utc_now()
    avatar_registry[avatar_id] = {
        "id": avatar_id,
        "name": payload.name,
        "measurements": payload.measurements.model_dump(),
        "created_at": created_at,
        "assets": [],
        "status": "created",
    }
    return AvatarResponse(
        status="created",
        avatarId=avatar_id,
        measurements=payload.measurements.model_dump(),
        requiresUpload=True,
        estimatedAt=created_at,
    )


@router.get("")
async def list_avatars():
    """List all avatars in the in-memory registry."""
    return {
        "avatars": [
            {
                "id": avatar_id,
                "name": data["name"],
                "status": data["status"],
                "created_at": data["created_at"],
            }
            for avatar_id, data in avatar_registry.items()
        ]
    }


@router.get("/{avatar_id}")
async def get_avatar(avatar_id: str):
    """Get avatar data by ID."""
    avatar = avatar_registry.get(avatar_id)
    if avatar is None:
        raise HTTPException(status_code=404, detail="Avatar not found")
    return {
        "avatarId": avatar_id,
        "name": avatar["name"],
        "measurements": avatar["measurements"],
        "created_at": avatar["created_at"],
        "assets": avatar["assets"],
    }


@router.delete("/{avatar_id}")
async def delete_avatar(avatar_id: str):
    """Delete an avatar and its uploaded assets."""
    avatar = avatar_registry.get(avatar_id)
    if avatar is None:
        raise HTTPException(status_code=404, detail="Avatar not found")

    for asset in avatar.get("assets", []):
        asset_path = _avatar_asset_path(asset.get("filename", ""))
        if asset_path is not None and asset_path.is_file():
            os.remove(asset_path)

    del avatar_registry[avatar_id]
    return {"status": "deleted", "avatarId": avatar_id}


@router.put("/{avatar_id}/upload")
async def upload_avatar_assets(
    avatar_id: str,
    file: UploadFile = File(...),
    asset_type: str = Form("mesh"),
    request: Request = None,
):
    """Upload a mesh or texture belonging to an avatar."""
    if asset_type not in ASSET_TYPE_PREFIXES:
        raise HTTPException(
            status_code=400,
            detail=(
                "asset_type must be one of: "
                f"{', '.join(sorted(ASSET_TYPE_PREFIXES))}."
            ),
        )

    avatar = avatar_registry.get(avatar_id)
    if avatar is None:
        raise HTTPException(status_code=404, detail="Avatar not found")
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")

    suffix = os.path.splitext(os.path.basename(file.filename))[1].lower()
    if asset_type == "mesh":
        if suffix not in MESH_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Mesh must be one of {sorted(MESH_EXTENSIONS)}.",
            )
    elif suffix not in IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Texture/garment must be one of {sorted(IMAGE_EXTENSIONS)}.",
        )

    # Stream the file body to validate size without buffering entire file
    content = b""
    try:
        async for chunk in file.iter_bytes(chunk_size=MAX_ASSET_BYTES_CHUNK):
            content += chunk
            # Check size after each chunk to reject oversized files early
            if len(content) > MAX_ASSET_BYTES:
                break
    except Exception:
        # If streaming fails, fall back to reading all and letting content validation handle it
        content = await file.read()

    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > MAX_ASSET_BYTES:
        raise HTTPException(status_code=413, detail="Asset exceeds the 25 MB limit.")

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
        raise HTTPException(status_code=500, detail="Invalid avatar asset path.")
    try:
        with open(file_path, "wb") as buffer:
            buffer.write(content)
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Failed to save file: {exc}") from exc

    asset = AvatarAsset(
        filename=filename,
        mime_type=file.content_type or "application/octet-stream",
        size=len(content),
        uploaded_at=utc_now(),
    )
    avatar["assets"].append(asset.model_dump())

    return {
        "avatarId": avatar_id,
        "filename": filename,
        "type": asset_type,
        "size": len(content),
        "status": "uploaded",
    }


@router.post("/{avatar_id}/generate-mesh")
async def generate_avatar_mesh(avatar_id: str):
    """
    Generate a procedural placeholder OBJ mesh scaled to the avatar's
    measurements. This is not a body reconstruction model.
    """
    avatar = avatar_registry.get(avatar_id)
    if avatar is None:
        raise HTTPException(status_code=404, detail="Avatar not found")

    mesh_filename = f"mesh_{avatar_id}.obj"
    mesh_path = _avatar_asset_path(mesh_filename)
    if mesh_path is None:
        raise HTTPException(status_code=500, detail="Invalid avatar mesh path")
    mesh_content = generate_procedural_mesh(avatar["measurements"])

    with open(mesh_path, "w", encoding="utf-8") as handle:
        handle.write(mesh_content)

    asset = AvatarAsset(
        filename=mesh_filename,
        mime_type="model/obj",
        size=len(mesh_content.encode("utf-8")),
        uploaded_at=utc_now(),
        generated=True,
    )
    avatar["assets"] = [
        entry for entry in avatar["assets"] if entry.get("filename") != mesh_filename
    ]
    avatar["assets"].append(asset.model_dump())
    avatar["status"] = "mesh_generated"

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
