"""Bounded streaming of multipart uploads to temporary files."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

from fastapi import HTTPException, UploadFile

CHUNK_SIZE = 1024 * 1024


async def read_upload_to_temp(
    file: UploadFile,
    *,
    max_bytes: int,
    temp_dir: Path,
    field_name: str = "File",
    limit_label: str = "10 MB",
) -> tuple[Path, int]:
    """Write an upload to a temporary file, rejecting bodies over the limit.

    The previous implementation accumulated bytes in memory and fell back to
    an unbounded ``await file.read()`` when streaming failed. This version
    always streams, always enforces the limit, and cleans up partial files.
    """
    temp_dir.mkdir(parents=True, exist_ok=True)
    descriptor, temp_name = tempfile.mkstemp(prefix=".upload-", dir=temp_dir)
    os.close(descriptor)
    temp_path = Path(temp_name)
    total = 0

    try:
        with temp_path.open("wb") as buffer:
            while True:
                chunk = await file.read(CHUNK_SIZE)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"{field_name} exceeds the {limit_label} limit.",
                    )
                buffer.write(chunk)
    except HTTPException:
        temp_path.unlink(missing_ok=True)
        raise
    except Exception as exc:
        temp_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=400,
            detail=f"{field_name} could not be read.",
        ) from exc

    if total == 0:
        temp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"{field_name} is empty.")

    return temp_path, total
