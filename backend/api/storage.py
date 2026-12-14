"""Local/R2 object storage helpers.

R2 failures are logged server-side and returned as generic 502 responses so
bucket names, endpoints, and credentials are never exposed to clients.
"""

from __future__ import annotations

import logging
import os
from typing import Any

from fastapi import HTTPException

logger = logging.getLogger(__name__)

USE_R2 = os.getenv("USE_R2", "false").lower() == "true"
R2_BUCKET_NAME = os.getenv("R2_BUCKET_NAME", "")
R2_ACCESS_KEY_ID = os.getenv("R2_ACCESS_KEY_ID", "")
R2_SECRET_ACCESS_KEY = os.getenv("R2_SECRET_ACCESS_KEY", "")
R2_ENDPOINT = os.getenv("R2_ENDPOINT", "https://ai-studio.r2.cloudflarestorage.com")


def storage_backend() -> str:
    return "r2" if USE_R2 and R2_BUCKET_NAME else "local"


def _r2_client() -> Any:
    try:
        import boto3
        from botocore.config import Config
    except ImportError as exc:  # pragma: no cover - dependency is declared optional
        logger.exception("R2 requested but boto3 is not installed")
        raise HTTPException(
            status_code=500,
            detail="Image storage is unavailable.",
        ) from exc

    return boto3.client(
        "s3",
        endpoint_url=R2_ENDPOINT,
        aws_access_key_id=R2_ACCESS_KEY_ID,
        aws_secret_access_key=R2_SECRET_ACCESS_KEY,
        config=Config(
            s3={"addressing_style": "path"},
            signature_version="s3v4",
        ),
    )


def _boto_errors() -> tuple[type[BaseException], ...]:
    try:
        from botocore.exceptions import BotoCoreError, ClientError
    except ImportError:  # pragma: no cover - handled by _r2_client
        return ()
    return BotoCoreError, ClientError


def upload_bytes(content: bytes, filename: str, content_type: str) -> None:
    if storage_backend() != "r2":
        raise RuntimeError("R2 upload requested while storage_backend is local.")
    try:
        _r2_client().put_object(
            Bucket=R2_BUCKET_NAME,
            Key=filename,
            Body=content,
            ContentType=content_type,
            ContentLength=len(content),
        )
    except _boto_errors() as exc:
        logger.exception("R2 upload failed for key %s", filename)
        raise HTTPException(
            status_code=502,
            detail="Image storage is temporarily unavailable.",
        ) from exc


def delete_object(filename: str) -> None:
    if storage_backend() != "r2":
        raise RuntimeError("R2 delete requested while storage_backend is local.")
    errors = _boto_errors()
    try:
        _r2_client().delete_object(Bucket=R2_BUCKET_NAME, Key=filename)
    except errors as exc:
        error_code = ""
        if hasattr(exc, "response"):
            error_code = exc.response.get("Error", {}).get("Code", "")
        if error_code in {"NoSuchKey", "404", "NotFound"}:
            return
        logger.exception("R2 delete failed for key %s", filename)
        raise HTTPException(
            status_code=502,
            detail="Image storage is temporarily unavailable.",
        ) from exc


def get_object(filename: str) -> tuple[Any, str]:
    try:
        response = _r2_client().get_object(Bucket=R2_BUCKET_NAME, Key=filename)
    except _boto_errors() as exc:
        error_code = ""
        if hasattr(exc, "response"):
            error_code = exc.response.get("Error", {}).get("Code", "")
        if error_code in {"NoSuchKey", "404", "NotFound"}:
            raise HTTPException(status_code=404, detail="File not found") from exc
        logger.exception("R2 read failed for key %s", filename)
        raise HTTPException(
            status_code=502,
            detail="Image storage is temporarily unavailable.",
        ) from exc

    return response["Body"], response.get("ContentType") or "application/octet-stream"
