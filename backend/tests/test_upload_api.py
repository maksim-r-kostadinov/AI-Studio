"""Automated upload-route tests using FastAPI's in-process TestClient.

These tests do not require a running server. They exercise the backend route
directly, including the multipart field name (``file``), MIME/format checks,
empty and oversized bodies, and filename sanitisation.

Run from the repository root:
    backend\\.venv\\Scripts\\python.exe -m pytest backend\\tests -q
"""

from __future__ import annotations

import io

from fastapi.testclient import TestClient
from PIL import Image

import main as backend_main
from api.routes import upload as upload_routes

client = TestClient(backend_main.app)

MAX_BYTES = 10 * 1024 * 1024


def _image_bytes(fmt: str, color: tuple[int, int, int]) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (8, 8), color).save(buffer, format=fmt)
    return buffer.getvalue()


PNG_BYTES = _image_bytes("PNG", (20, 120, 220))
JPEG_BYTES = _image_bytes("JPEG", (220, 40, 40))


def _post_image(
    content: bytes,
    *,
    filename: str = "test.png",
    content_type: str = "image/png",
):
    return client.post(
        "/upload/image",
        files={"file": (filename, content, content_type)},
    )


def test_valid_png_upload_and_delete() -> None:
    response = _post_image(PNG_BYTES, filename="holiday.png")

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["size"] == len(PNG_BYTES)
    assert payload["storage"] == "local"
    assert payload["filename"].endswith(".png")

    stored = upload_routes.UPLOAD_DIR / payload["filename"]
    assert stored.is_file()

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
