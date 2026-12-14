"""R2 storage tests with a fake S3 client; no network calls are made."""

from __future__ import annotations

import io
import uuid

import pytest
from botocore.exceptions import ClientError
from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image

import main as backend_main
from api import storage
from api.routes import upload as upload_routes
from tests.auth_utils import PASSWORD


def _png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4), (40, 140, 60)).save(buffer, format="PNG")
    return buffer.getvalue()


PNG_BYTES = _png_bytes()


class FakeR2:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str, int]] = {}
        self.deleted: list[str] = []

    def put_object(self, **kwargs):
        key = kwargs["Key"]
        self.objects[key] = (
            bytes(kwargs["Body"]),
            kwargs["ContentType"],
            kwargs["ContentLength"],
        )

    def get_object(self, **kwargs):
        key = kwargs["Key"]
        if key not in self.objects:
            raise ClientError(
                {"Error": {"Code": "NoSuchKey", "Message": "missing"}},
                "GetObject",
            )
        body, content_type, _size = self.objects[key]
        return {"Body": io.BytesIO(body), "ContentType": content_type}

    def delete_object(self, **kwargs):
        key = kwargs["Key"]
        self.deleted.append(key)
        if key not in self.objects:
            raise ClientError(
                {"Error": {"Code": "NoSuchKey", "Message": "missing"}},
                "DeleteObject",
            )
        del self.objects[key]


@pytest.fixture
def fake_r2(monkeypatch):
    fake = FakeR2()
    monkeypatch.setattr(storage, "USE_R2", True)
    monkeypatch.setattr(storage, "R2_BUCKET_NAME", "test-bucket")
    monkeypatch.setattr(storage, "_r2_client", lambda: fake)
    return fake


def test_r2_upload_read_and_delete_round_trip(fake_r2) -> None:
    storage.upload_bytes(PNG_BYTES, "photo.png", "image/png")

    body, content_type = storage.get_object("photo.png")
    assert body.read() == PNG_BYTES
    assert content_type == "image/png"

    storage.delete_object("photo.png")
    assert fake_r2.deleted == ["photo.png"]

    with pytest.raises(HTTPException) as missing:
        storage.get_object("photo.png")
    assert missing.value.status_code == 404
    assert missing.value.detail == "File not found"


def test_r2_delete_of_missing_object_is_idempotent(fake_r2) -> None:
    storage.delete_object("never-existed.png")
    assert fake_r2.deleted == ["never-existed.png"]


def test_r2_errors_are_sanitized(fake_r2, monkeypatch) -> None:
    def failing_put(**_kwargs):
        raise ClientError(
            {
                "Error": {
                    "Code": "InternalError",
                    "Message": "bucket test-bucket is unavailable",
                }
            },
            "PutObject",
        )

    monkeypatch.setattr(fake_r2, "put_object", failing_put)
    with pytest.raises(HTTPException) as raised:
        storage.upload_bytes(PNG_BYTES, "photo.png", "image/png")

    assert raised.value.status_code == 502
    assert raised.value.detail == "Image storage is temporarily unavailable."
    assert "test-bucket" not in raised.value.detail


def test_upload_and_serve_route_with_r2_backend(monkeypatch) -> None:
    stored: dict[str, tuple[bytes, str]] = {}
    deleted: list[str] = []

    def fake_upload(content: bytes, filename: str, content_type: str) -> None:
        stored[filename] = (content, content_type)

    monkeypatch.setattr(upload_routes, "storage_backend", lambda: "r2")
    monkeypatch.setattr(upload_routes, "upload_bytes", fake_upload)
    monkeypatch.setattr(upload_routes, "delete_object", deleted.append)
    monkeypatch.setattr(
        backend_main,
        "get_object",
        lambda filename: (
            io.BytesIO(stored[filename][0]),
            stored[filename][1],
        ),
    )

    client = TestClient(backend_main.app)
    registered = client.post(
        "/auth/register",
        json={
            "email": f"r2-{uuid.uuid4().hex}@example.com",
            "password": PASSWORD,
        },
    )
    assert registered.status_code == 201, registered.text

    uploaded = client.post(
        "/upload/image",
        files={"file": ("r2-photo.png", PNG_BYTES, "image/png")},
    )
    assert uploaded.status_code == 200, uploaded.text
    payload = uploaded.json()
    assert payload["storage"] == "r2"
    filename = payload["filename"]
    assert filename in stored

    served = client.get(f"/uploads/{filename}")
    assert served.status_code == 200
    assert served.headers["content-type"].startswith("image/png")
    assert served.content == stored[filename][0]

    removed = client.delete(f"/upload/image/{filename}")
    assert removed.status_code == 200, removed.text
    assert deleted == [filename]
    assert client.get(f"/uploads/{filename}").status_code == 404


def test_upload_route_sanitizes_r2_failure(monkeypatch) -> None:
    def failing_upload(_content: bytes, _filename: str, _content_type: str) -> None:
        raise HTTPException(
            status_code=502,
            detail="Image storage is temporarily unavailable.",
        )

    monkeypatch.setattr(upload_routes, "storage_backend", lambda: "r2")
    monkeypatch.setattr(upload_routes, "upload_bytes", failing_upload)

    client = TestClient(backend_main.app)
    registered = client.post(
        "/auth/register",
        json={
            "email": f"r2-fail-{uuid.uuid4().hex}@example.com",
            "password": PASSWORD,
        },
    )
    assert registered.status_code == 201, registered.text

    response = client.post(
        "/upload/image",
        files={"file": ("r2-photo.png", PNG_BYTES, "image/png")},
    )
    assert response.status_code == 502
    assert response.json()["detail"] == "Image storage is temporarily unavailable."
    assert "bucket" not in response.text.lower()
