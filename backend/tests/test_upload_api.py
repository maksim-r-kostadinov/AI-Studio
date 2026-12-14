"""Authenticated upload-route tests using FastAPI's in-process TestClient.

These tests do not require a running server. They exercise the backend route
directly, including the multipart field name (``file``), MIME/format checks,
empty and oversized bodies, metadata stripping, and user isolation.

Run from the repository root:
    backend\\.venv\\Scripts\\python.exe -m pytest backend\\tests -q
"""

from __future__ import annotations

import io
import uuid

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import main as backend_main
from api.routes import upload as upload_routes
from tests.auth_utils import PASSWORD, unique_email

client = TestClient(backend_main.app)

MAX_BYTES = 10 * 1024 * 1024


def _image_bytes(fmt: str, color: tuple[int, int, int]) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (8, 8), color).save(buffer, format=fmt)
    return buffer.getvalue()


def _animated_gif_with_comment() -> bytes:
    buffer = io.BytesIO()
    frames = [
        Image.new("RGB", (8, 8), (200, 20, 20)),
        Image.new("RGB", (8, 8), (20, 20, 200)),
    ]
    frames[0].save(
        buffer,
        format="GIF",
        save_all=True,
        append_images=frames[1:],
        duration=100,
        loop=0,
        comment=b"secret-gif-comment",
    )
    return buffer.getvalue()


PNG_BYTES = _image_bytes("PNG", (20, 120, 220))
JPEG_BYTES = _image_bytes("JPEG", (220, 40, 40))


@pytest.fixture(scope="module", autouse=True)
def _authenticated_client():
    response = client.post(
        "/auth/register",
        json={"email": unique_email("upload"), "password": PASSWORD},
    )
    assert response.status_code == 201, response.text
    yield


def _post_image(
    content: bytes,
    *,
    filename: str = "test.png",
    content_type: str = "image/png",
    http_client: TestClient | None = None,
):
    return (http_client or client).post(
        "/upload/image",
        files={"file": (filename, content, content_type)},
    )


def test_valid_png_upload_and_delete() -> None:
    response = _post_image(PNG_BYTES, filename="holiday.png")

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["size"] > 0
    assert payload["storage"] == "local"
    assert payload["filename"].endswith(".png")

    stored = upload_routes.UPLOAD_DIR / payload["filename"]
    assert stored.is_file()
    assert stored.stat().st_size == payload["size"]

    served = client.get(f"/uploads/{payload['filename']}")
    assert served.status_code == 200
    assert served.headers["content-type"].startswith("image/png")

    deleted = client.delete(f"/upload/image/{payload['filename']}")
    assert deleted.status_code == 200
    assert not stored.exists()


def test_rejects_wrong_multipart_field_name() -> None:
    response = client.post(
        "/upload/image",
        files={"image": ("test.png", PNG_BYTES, "image/png")},
    )

    assert response.status_code == 422


def test_rejects_unsupported_mime_type() -> None:
    response = _post_image(
        b"plain text", filename="notes.txt", content_type="text/plain"
    )

    assert response.status_code == 400
    assert "JPEG" in response.json()["detail"]


def test_rejects_malformed_image() -> None:
    response = _post_image(b"not a valid image", filename="fake.jpg")

    assert response.status_code == 400
    assert "valid image" in response.json()["detail"].lower()


def test_rejects_content_type_mismatch() -> None:
    response = _post_image(PNG_BYTES, filename="fake.jpg", content_type="image/jpeg")

    assert response.status_code == 400
    assert "valid image" in response.json()["detail"].lower()


def test_rejects_empty_file() -> None:
    response = _post_image(b"", filename="empty.jpg", content_type="image/jpeg")

    assert response.status_code == 400
    assert "empty" in response.json()["detail"].lower()


def test_rejects_body_over_limit() -> None:
    response = _post_image(
        b"\x00" * (MAX_BYTES + 1),
        filename="oversized.jpg",
        content_type="image/jpeg",
    )

    assert response.status_code == 413
    assert "10 MB" in response.json()["detail"]


def test_exactly_at_limit_reaches_image_validation() -> None:
    # 10 MiB is accepted by the size check; invalid image bytes then fail
    # validation with 400 rather than the 413 size rejection.
    response = _post_image(
        b"\x00" * MAX_BYTES,
        filename="boundary.jpg",
        content_type="image/jpeg",
    )

    assert response.status_code == 400
    assert "valid image" in response.json()["detail"].lower()


def test_sanitizes_traversal_filename() -> None:
    response = _post_image(PNG_BYTES, filename="../../outside.png")

    assert response.status_code == 200, response.text
    stored_name = response.json()["filename"]
    assert ".." not in stored_name
    assert "/" not in stored_name
    assert "\\" not in stored_name
    stored = upload_routes.UPLOAD_DIR / stored_name
    assert stored.is_file()
    assert stored.parent == upload_routes.UPLOAD_DIR


def test_upload_strips_exif_and_gif_metadata() -> None:
    image = Image.new("RGB", (8, 8), (10, 80, 160))
    exif = image.getexif()
    exif[0x010F] = "TestCamera"
    exif[0x0110] = "TestModel"
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", exif=exif)
    assert buffer.getvalue()

    response = _post_image(
        buffer.getvalue(),
        filename="with-exif.jpg",
        content_type="image/jpeg",
    )
    assert response.status_code == 200, response.text

    served = client.get(f"/uploads/{response.json()['filename']}")
    assert served.status_code == 200
    with Image.open(io.BytesIO(served.content)) as stored:
        stored.load()
        metadata = stored.getexif()
        assert metadata.get(0x010F) is None
        assert metadata.get(0x0110) is None

    gif_response = _post_image(
        _animated_gif_with_comment(),
        filename="animated.gif",
        content_type="image/gif",
    )
    assert gif_response.status_code == 200, gif_response.text
    gif_served = client.get(f"/uploads/{gif_response.json()['filename']}")
    assert gif_served.status_code == 200
    with Image.open(io.BytesIO(gif_served.content)) as stored:
        stored.load()
        assert stored.info.get("comment") is None
        assert getattr(stored, "n_frames", 1) == 2


def test_upload_requires_authentication() -> None:
    anonymous = TestClient(backend_main.app)

    upload = _post_image(PNG_BYTES, http_client=anonymous)
    assert upload.status_code == 401

    served = anonymous.get("/uploads/example.png")
    assert served.status_code == 401


def test_uploads_are_isolated_between_users() -> None:
    owner = _post_image(PNG_BYTES, filename="owner.png")
    assert owner.status_code == 200, owner.text
    filename = owner.json()["filename"]

    other = TestClient(backend_main.app)
    response = other.post(
        "/auth/register",
        json={"email": unique_email("other"), "password": PASSWORD},
    )
    assert response.status_code == 201, response.text

    assert other.get(f"/uploads/{filename}").status_code == 404
    assert other.delete(f"/upload/image/{filename}").status_code == 404
    assert client.get(f"/uploads/{filename}").status_code == 200

    assert client.delete(f"/upload/image/{filename}").status_code == 200
