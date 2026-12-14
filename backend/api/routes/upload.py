"""Authenticated image upload, serving, and deletion.

Files are streamed to a temporary file with a hard 10 MiB cap, validated and
re-encoded to strip metadata, then stored locally or in R2. Every uploaded
file has a database record owned by the authenticated user.
"""

from __future__ import annotations

import logging
import os
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from api.auth import get_current_user
from api.db import get_db
from api.images import ALLOWED_IMAGE_TYPES, sanitize_image
from api.models import Upload as UploadRecord
from api.models import User
from api.storage import delete_object, storage_backend, upload_bytes
from api.upload_utils import read_upload_to_temp

logger = logging.getLogger(__name__)

router = APIRouter()

_DEFAULT_UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads"
UPLOAD_DIR = (
    Path(os.getenv("UPLOAD_DIR") or str(_DEFAULT_UPLOAD_DIR)).expanduser().resolve()
)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_IMAGE_BYTES = 10 * 1024 * 1024


def resolve_upload_path(filename: str) -> Path | None:
    """Resolve a name under UPLOAD_DIR, or return None if it escapes."""
    # Stored names never contain backslashes; reject them so Windows-style
    # traversal is rejected consistently on POSIX as well.
    if not filename or "\\" in filename:
        return None
    try:
        candidate = (UPLOAD_DIR / filename).resolve()
    except (OSError, ValueError):
        return None
    if candidate == UPLOAD_DIR or not candidate.is_relative_to(UPLOAD_DIR):
        return None
    return candidate


def _timestamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")


def _safe_filename(original: str, extension: str) -> str:
    stem, _ = os.path.splitext(os.path.basename(original or "image"))
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._") or "image"
    return f"{stem[:60]}_{_timestamp()}_{secrets.token_hex(3)}{extension}"


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _remove_stored(storage_kind: str, filename: str) -> None:
    try:
        if storage_kind == "r2":
            delete_object(filename)
        else:
            path = resolve_upload_path(filename)
            if path is not None:
                path.unlink(missing_ok=True)
    except Exception:
        logger.exception("Failed to clean up stored object %s", filename)


@router.post("/image")
async def upload_image(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Upload and store an image for the authenticated user."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")

    content_type = file.content_type or ""
    extension = ALLOWED_IMAGE_TYPES.get(content_type)
    if extension is None:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG, WebP, or GIF images are allowed.",
        )

    temp_path, _incoming_size = await read_upload_to_temp(
        file,
        max_bytes=MAX_IMAGE_BYTES,
        temp_dir=UPLOAD_DIR,
        field_name="Uploaded file",
        limit_label="10 MB",
    )
    try:
        content = await run_in_threadpool(sanitize_image, temp_path, content_type)
    finally:
        temp_path.unlink(missing_ok=True)

    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds the 10 MB limit")

    filename = _safe_filename(file.filename, extension)
    storage_kind = storage_backend()

    try:
        if storage_kind == "r2":
            await run_in_threadpool(upload_bytes, content, filename, content_type)
        else:
            file_path = resolve_upload_path(filename)
            if file_path is None:
                raise HTTPException(status_code=500, detail="Upload could not be saved.")
            await run_in_threadpool(file_path.write_bytes, content)
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Failed to store uploaded image %s", filename)
        raise HTTPException(
            status_code=500,
            detail="Upload could not be saved.",
        ) from exc

    record = UploadRecord(
        user_id=user.id,
        filename=filename,
        content_type=content_type,
        size=len(content),
        storage=storage_kind,
        created_at=_utc_now(),
    )
    db.add(record)
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        _remove_stored(storage_kind, filename)
        logger.exception("Failed to record uploaded image %s", filename)
        raise HTTPException(
            status_code=500,
            detail="Upload could not be saved.",
        ) from exc

    url = f"/uploads/{filename}"
    return {
        "filename": filename,
        "size": len(content),
        "path": url,
        "url": url,
        "storage": storage_kind,
        "uploaded_at": _utc_now(),
    }


@router.delete("/image/{filename}")
async def delete_image(
    filename: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete an uploaded image owned by the authenticated user."""
    safe_name = os.path.basename(filename)
    record = db.scalar(
        select(UploadRecord).where(
            UploadRecord.filename == safe_name,
            UploadRecord.user_id == user.id,
        )
    )
    if record is None:
        raise HTTPException(status_code=404, detail="File not found")

    if record.storage == "r2":
        await run_in_threadpool(delete_object, safe_name)
    else:
        file_path = resolve_upload_path(safe_name)
        if file_path is None:
            raise HTTPException(status_code=404, detail="File not found")
        if file_path.is_file():
            await run_in_threadpool(file_path.unlink)

    db.delete(record)
    db.commit()
    return {"status": "deleted", "filename": safe_name}
