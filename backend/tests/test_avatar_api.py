"""Avatar API tests: persistence, ownership isolation, and asset lifecycle."""

from __future__ import annotations

import io
import uuid

from fastapi.testclient import TestClient
from PIL import Image

import main as backend_main
from api.auth import SESSION_COOKIE_NAME
from api.routes import avatar as avatar_routes
from tests.auth_utils import PASSWORD

MEASUREMENTS = {
    "bust": 92,
    "waist": 71,
    "hips": 98,
    "height": 172,
    "shoulderWidth": 41,
    "chestDepth": 22,
}


def _png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4), (10, 90, 160)).save(buffer, format="PNG")
    return buffer.getvalue()


PNG_BYTES = _png_bytes()
MESH_BYTES = b"o Box\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"


def _jpeg_with_exif() -> bytes:
    image = Image.new("RGB", (8, 8), (200, 60, 40))
    exif = image.getexif()
    exif[0x010F] = "TestCamera"
    exif[0x0110] = "TestModel"
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", exif=exif)
    return buffer.getvalue()


def _client() -> TestClient:
    client = TestClient(backend_main.app)
    response = client.post(
        "/auth/register",
        json={"email": f"avatar-{uuid.uuid4().hex}@example.com", "password": PASSWORD},
    )
    assert response.status_code == 201, response.text
    return client


def _create(client: TestClient, name: str = "Studio avatar") -> str:
    response = client.post(
        "/avatar/create",
        json={"name": name, "measurements": MEASUREMENTS},
    )
    assert response.status_code == 200, response.text
    return response.json()["avatarId"]


def _upload(
    client: TestClient,
    avatar_id: str,
    asset_type: str,
    filename: str,
    content: bytes,
    content_type: str = "application/octet-stream",
):
    return client.put(
        f"/avatar/{avatar_id}/upload",
        data={"asset_type": asset_type},
        files={"file": (filename, content, content_type)},
    )


def test_create_get_and_list_persist_measurements() -> None:
    client = _client()
    avatar_id = _create(client, "Evening look")

    created = client.get(f"/avatar/{avatar_id}")
    assert created.status_code == 200, created.text
    payload = created.json()
    assert payload["avatarId"] == avatar_id
    assert payload["name"] == "Evening look"
    for key, value in MEASUREMENTS.items():
        assert payload["measurements"][key] == value
    assert payload["assets"] == []

    listing = client.get("/avatar")
    assert listing.status_code == 200
    ids = [item["id"] for item in listing.json()["avatars"]]
    assert avatar_id in ids


def test_avatar_persists_for_bearer_token_client() -> None:
    client = _client()
    avatar_id = _create(client)
    token = client.cookies.get(SESSION_COOKIE_NAME)
    assert token

    later = TestClient(backend_main.app)
    listing = later.get(
        "/avatar", headers={"authorization": f"Bearer {token}"}
    )
    assert listing.status_code == 200, listing.text
    assert avatar_id in [item["id"] for item in listing.json()["avatars"]]


def test_generate_mesh_records_asset_and_serves_it() -> None:
    client = _client()
    avatar_id = _create(client)

    generated = client.post(f"/avatar/{avatar_id}/generate-mesh")
    assert generated.status_code == 200, generated.text
    mesh = generated.json()["mesh"]
    assert mesh.endswith(".obj")

    stored = avatar_routes.AVATAR_DIR / mesh
    assert stored.is_file()
    content = stored.read_text(encoding="utf-8")
    assert content.startswith("o Avatar")
    assert "v " in content
    expected_bytes = stored.read_bytes()

    detail = client.get(f"/avatar/{avatar_id}")
    assets = detail.json()["assets"]
    assert len(assets) == 1
    assert assets[0]["filename"] == mesh
    assert assets[0]["generated"] is True

    served = client.get(f"/uploads/avatars/{mesh}")
    assert served.status_code == 200
    assert served.content == expected_bytes


def test_avatar_texture_is_reencoded_and_client_mime_is_ignored() -> None:
    client = _client()
    avatar_id = _create(client)
    uploaded = _upload(
        client,
        avatar_id,
        "texture",
        "fabric.jpg",
        _jpeg_with_exif(),
        content_type="text/html",
    )
    assert uploaded.status_code == 200, uploaded.text
    filename = uploaded.json()["filename"]

    asset = client.get(f"/avatar/{avatar_id}").json()["assets"][0]
    assert asset["filename"] == filename
    assert asset["mime_type"] == "image/jpeg"

    served = client.get(f"/uploads/avatars/{filename}")
    assert served.status_code == 200
    assert served.headers["content-type"].startswith("image/jpeg")
    with Image.open(io.BytesIO(served.content)) as stored:
        metadata = stored.getexif()
        assert metadata.get(0x010F) is None
        assert metadata.get(0x0110) is None


def test_delete_removes_avatar_record_and_files() -> None:
    client = _client()
    avatar_id = _create(client)
    uploaded = _upload(client, avatar_id, "texture", "fabric.png", PNG_BYTES)
    assert uploaded.status_code == 200, uploaded.text
    stored = avatar_routes.AVATAR_DIR / uploaded.json()["filename"]
    assert stored.is_file()

    deleted = client.delete(f"/avatar/{avatar_id}")
    assert deleted.status_code == 200, deleted.text
    assert client.get(f"/avatar/{avatar_id}").status_code == 404
    assert not stored.exists()


def test_avatars_are_isolated_between_users() -> None:
    owner = _client()
    avatar_id = _create(owner)

    other = _client()
    assert other.get(f"/avatar/{avatar_id}").status_code == 404
    assert other.delete(f"/avatar/{avatar_id}").status_code == 404
    assert other.get("/avatar").json()["avatars"] == []
    assert (
        _upload(other, avatar_id, "mesh", "body.obj", MESH_BYTES).status_code
        == 404
    )


def test_avatar_endpoints_require_authentication() -> None:
    anonymous = TestClient(backend_main.app)
    assert anonymous.get("/avatar").status_code == 401
    assert (
        anonymous.post(
            "/avatar/create",
            json={"name": "x", "measurements": MEASUREMENTS},
        ).status_code
        == 401
    )
    assert anonymous.get("/avatar/avatar_missing").status_code == 401


def test_invalid_measurements_are_rejected() -> None:
    client = _client()
    response = client.post(
        "/avatar/create",
        json={"name": "Broken", "measurements": {"bust": 90}},
    )
    assert response.status_code == 422


def test_missing_upload_file_is_rejected() -> None:
    client = _client()
    avatar_id = _create(client)
    response = client.put(
        f"/avatar/{avatar_id}/upload",
        data={"asset_type": "mesh"},
    )
    assert response.status_code == 422


def test_avatar_asset_upload_is_size_limited() -> None:
    client = _client()
    avatar_id = _create(client)
    oversized = b"\x00" * (avatar_routes.MAX_ASSET_BYTES + 1)

    response = _upload(client, avatar_id, "mesh", "large.obj", oversized)
    assert response.status_code == 413
    assert "25 MB" in response.json()["detail"]
