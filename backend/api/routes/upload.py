"""
Image upload route.

Supports local filesystem storage by default and Cloudflare R2 when
USE_R2=true and the bucket credentials are configured. Files are served by
the ``/uploads/{filename}`` route in ``main.py``.
"""

from __future__ import annotations

import io
import os
import re
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

router = APIRouter()

# Anchor the upload directory to the backend package instead of the current
# working directory, so uvicorn started from the repo root and from backend/
# use the same location.
_DEFAULT_UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads"
# ``or`` (not a getenv default) is deliberate: an empty value in .env must not
# collapse the upload root to the current working directory.
UPLOAD_DIR = Path(
    os.getenv("UPLOAD_DIR") or str(_DEFAULT_UPLOAD_DIR)
).expanduser().resolve()
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_BYTES_CHUNK = 1024 * 1024  # Read in 1 MiB chunks for streaming validation


def resolve_upload_path(filename: str) -> Path | None:
    """Resolve a name under UPLOAD_DIR, or return None if it escapes."""
    if not filename:
        return None
    try:
        candidate = (UPLOAD_DIR / filename).resolve()
    except (OSError, ValueError):
        return None
    if candidate == UPLOAD_DIR or not candidate.is_relative_to(UPLOAD_DIR):
        return None
    return candidate


# Only raster formats the UI accepts. SVG is deliberately excluded because it
# can contain active content and uploads are served from the API origin.
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}

# Pillow format name that must match the declared content type. Uploads are
# served from the API origin, so arbitrary bytes with an image content type
# (for example HTML renamed to image/png) must be rejected.
_EXPECTED_FORMATS = {
    "image/jpeg": "JPEG",
    "image/png": "PNG",
    "image/webp": "WEBP",
    "image/gif": "GIF",
}

# Configuration
USE_R2 = os.getenv("USE_R2", "false").lower() == "true"
R2_BUCKET_NAME = os.getenv("R2_BUCKET_NAME", "")
R2_ACCESS_KEY_ID = os.getenv("R2_ACCESS_KEY_ID", "")
R2_SECRET_ACCESS_KEY = os.getenv("R2_SECRET_ACCESS_KEY", "")
R2_ENDPOINT = os.getenv("R2_ENDPOINT", "https://ai-studio.r2.cloudflarestorage.com")
R2_PUBLIC_BASE_URL = os.getenv("R2_PUBLIC_BASE_URL", "").rstrip("/")


def _timestamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")


def _safe_filename(original: str, extension: str) -> str:
    stem, _ = os.path.splitext(os.path.basename(original or "image"))
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._") or "image"
    return f"{stem[:60]}_{_timestamp()}{extension}"


def _public_url(request: Request | None, filename: str) -> str:
    if request is not None:
        return str(request.base_url).rstrip("/") + f"/uploads/{filename}"
    return f"/uploads/{filename}"


def _verify_image(content: bytes, content_type: str) -> None:
    try:
        with Image.open(io.BytesIO(content)) as image:
            expected = _EXPECTED_FORMATS[content_type]
            if image.format != expected:
                raise ValueError(f"expected {expected}, got {image.format}")
            image.load()
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombError,
    ) as exc:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is not a valid image of the declared type.",
        ) from exc


@router.post("/image")
async def upload_image(file: UploadFile = File(...), request: Request = None):
    """Upload and store an image (local disk by default, R2 when configured)."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")
    content_type = file.content_type or ""
    extension = ALLOWED_IMAGE_TYPES.get(content_type)
    if extension is None:
        raise HTTPException(
            status_code=400,
            detail="Only JPEG, PNG, WebP, or GIF images are allowed.",
        )

    # Stream the file body to validate size without buffering entire file
    content = b""
    chunk_num = 0
    try:
        async for chunk in file.iter_bytes(chunk_size=MAX_IMAGE_BYTES_CHUNK):
            content += chunk
            chunk_num += 1
            # Check size after each chunk to reject oversized files early
            if len(content) > MAX_IMAGE_BYTES:
                # Partial read already consumed, but we have enough to reject
                break
    except Exception:
        # If streaming fails, fall back to reading all and letting content validation handle it
        content = await file.read()

    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds the 10 MB limit")
    await run_in_threadpool(_verify_image, content, content_type)

    filename = _safe_filename(file.filename, extension)

    if USE_R2 and R2_BUCKET_NAME:
        result = await upload_to_r2(content, filename, content_type)
        result["url"] = (
            f"{R2_PUBLIC_BASE_URL}/{filename}" if R2_PUBLIC_BASE_URL else result["path"]
        )
    else:
        result = await upload_to_local(content, filename)
        result["url"] = _public_url(request, filename)

    result["uploaded_at"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    return result


async def upload_to_local(content: bytes, filename: str) -> dict:
    file_path = resolve_upload_path(filename)
    if file_path is None:
        raise HTTPException(status_code=400, detail="Invalid upload path")
    try:
        with open(file_path, "wb") as buffer:
            buffer.write(content)
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Upload failed: {exc}") from exc

    return {
        "filename": filename,
        "size": len(content),
        "path": f"/uploads/{filename}",
        "storage": "local",
    }


async def upload_to_r2(content: bytes, filename: str, content_type: str) -> dict:
    try:
        import boto3
        from botocore.exceptions import BotoCoreError, ClientError
    except ImportError as exc:
        raise HTTPException(
            status_code=500, detail="R2 storage requested but boto3 is not installed."
        ) from exc

    try:
        client = boto3.client(
            "s3",
            endpoint_url=R2_ENDPOINT,
            aws_access_key_id=R2_ACCESS_KEY_ID,
            aws_secret_access_key=R2_SECRET_ACCESS_KEY,
            config=boto3.session.Config(s3={"addressing_style": "path"}),
        )
        client.put_object(
            Bucket=R2_BUCKET_NAME,
            Key=filename,
            Body=content,
            ContentType=content_type,
        )
    except (BotoCoreError, ClientError) as exc:
        raise HTTPException(status_code=502, detail=f"R2 upload failed: {exc}") from exc

    return {
        "filename": filename,
        "size": len(content),
        "path": f"{R2_ENDPOINT}/{R2_BUCKET_NAME}/{filename}",
        "storage": "r2",
    }


@router.delete("/image/{filename}")
async def delete_image(filename: str):
    """Delete a locally stored image."""
    safe_name = os.path.basename(filename)
    file_path = resolve_upload_path(safe_name)
    if file_path is None or not file_path.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    try:
        os.remove(file_path)
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Delete failed: {exc}") from exc
    return {"status": "deleted", "filename": safe_name}
