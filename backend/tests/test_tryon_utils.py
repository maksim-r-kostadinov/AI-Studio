"""Bounded upload reading for the try-on estimation endpoint."""

from __future__ import annotations

import asyncio
import io

import pytest
from fastapi import HTTPException
from starlette.datastructures import Headers, UploadFile

from api.routes import tryon as tryon_routes


def _upload(
    content: bytes,
    *,
    filename: str | None = "photo.png",
    content_type: str = "image/png",
) -> UploadFile:
    return UploadFile(
        file=io.BytesIO(content),
        filename=filename,
        headers=Headers({"content-type": content_type}),
    )


def test_read_image_returns_valid_bytes() -> None:
    result = asyncio.run(tryon_routes._read_image(_upload(b"abc"), "Image"))
    assert result == b"abc"


def test_read_image_rejects_empty_and_missing_name() -> None:
    with pytest.raises(HTTPException) as empty:
        asyncio.run(tryon_routes._read_image(_upload(b""), "Image"))
    assert empty.value.status_code == 400
    assert "empty" in empty.value.detail.lower()

    with pytest.raises(HTTPException) as unnamed:
        asyncio.run(
            tryon_routes._read_image(_upload(b"abc", filename=None), "Image")
        )
    assert unnamed.value.status_code == 400


def test_read_image_rejects_non_image_content_type() -> None:
    with pytest.raises(HTTPException) as raised:
        asyncio.run(
            tryon_routes._read_image(
                _upload(b"abc", content_type="text/plain"), "Image"
            )
        )
    assert raised.value.status_code == 400


def test_read_image_enforces_the_limit(monkeypatch) -> None:
    monkeypatch.setattr(tryon_routes, "MAX_IMAGE_BYTES", 4)
    monkeypatch.setattr(tryon_routes, "MAX_IMAGE_BYTES_CHUNK", 2)

    assert (
        asyncio.run(tryon_routes._read_image(_upload(b"abcd"), "Image"))
        == b"abcd"
    )

    with pytest.raises(HTTPException) as raised:
        asyncio.run(tryon_routes._read_image(_upload(b"abcde"), "Image"))
    assert raised.value.status_code == 413
    assert "10 MB" in raised.value.detail
