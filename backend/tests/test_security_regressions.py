"""Security regression tests for upload paths and avatar asset handling.

Run from the repository root with the project venv:

    backend\\.venv\\Scripts\\python.exe -m pytest backend\\tests -q

These tests use FastAPI's in-process TestClient. The database and upload root
are configured by ``tests/conftest.py`` before the application is imported.
"""

from __future__ import annotations

import io
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import uuid
from pathlib import Path
from urllib.parse import quote

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

_TEST_ROOT = Path(tempfile.mkdtemp(prefix="ai-studio-security-tests-"))
# Respect the shared directory configured by conftest.py when pytest is used;
# fall back to this module's own root when the file is run directly.
_TEST_UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR") or (_TEST_ROOT / "uploads"))
os.environ["UPLOAD_DIR"] = str(_TEST_UPLOAD_DIR)
os.environ["USE_R2"] = "false"

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

import main as backend_main  # noqa: E402
from api.db import SessionLocal  # noqa: E402
from api.models import AvatarAsset as AvatarAssetRecord  # noqa: E402
from api.routes import avatar as avatar_routes  # noqa: E402
from api.routes import upload as upload_routes  # noqa: E402

_DEFAULT_UPLOAD_DIR = (BACKEND_DIR / "uploads").resolve()
PASSWORD = "correct horse battery staple"


def _png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4), (220, 40, 40)).save(buffer, format="PNG")
    return buffer.getvalue()


PNG_BYTES = _png_bytes()
MESH_BYTES = b"o Box\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"


def _unique_email() -> str:
    return f"security-{uuid.uuid4().hex}@example.com"


def _authenticated_client() -> TestClient:
    client = TestClient(backend_main.app)
    response = client.post(
        "/auth/register",
        json={"email": _unique_email(), "password": PASSWORD},
    )
    assert response.status_code == 201, response.text
    return client


def _create_avatar(client: TestClient) -> str:
    response = client.post(
        "/avatar/create",
        json={
            "name": "Security test",
            "measurements": {
                "bust": 90,
                "waist": 70,
                "hips": 95,
                "height": 170,
                "shoulderWidth": 40,
                "chestDepth": 20,
            },
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["avatarId"]


def _upload_avatar_asset(
    client: TestClient,
    avatar_id: str,
    asset_type: str,
    filename: str,
    content: bytes,
):
    return client.put(
        f"/avatar/{avatar_id}/upload",
        data={"asset_type": asset_type},
        files={"file": (filename, content, "application/octet-stream")},
    )


def _snapshot_outside_avatar_dir() -> set[Path]:
    """Files under the test root that are not inside the avatar directory."""
    files: set[Path] = set()
    for candidate in _TEST_ROOT.rglob("*"):
        if not candidate.is_file():
            continue
        if avatar_routes.AVATAR_DIR == candidate or avatar_routes.AVATAR_DIR in candidate.parents:
            continue
        files.add(candidate.resolve())
    return files


def tearDownModule() -> None:
    shutil.rmtree(_TEST_ROOT, ignore_errors=True)


class UploadDirectoryConfigTests(unittest.TestCase):
    """The upload root must never resolve to the process working directory."""

    def _resolve_in_child(self, value: str | None, force_empty: bool = False) -> Path:
        env = os.environ.copy()
        env.pop("UPLOAD_DIR", None)
        if value is not None:
            env["UPLOAD_DIR"] = value
        setup = "import os; os.environ['UPLOAD_DIR'] = ''; " if force_empty else ""
        code = setup + "from api.routes.upload import UPLOAD_DIR; print(UPLOAD_DIR)"
        result = subprocess.run(
            [sys.executable, "-c", code],
            cwd=BACKEND_DIR,
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        return Path(result.stdout.strip()).resolve()

    def test_unset_uses_default_upload_dir(self) -> None:
        self.assertEqual(self._resolve_in_child(None), _DEFAULT_UPLOAD_DIR)

    def test_empty_uses_default_upload_dir(self) -> None:
        self.assertEqual(
            self._resolve_in_child("", force_empty=True), _DEFAULT_UPLOAD_DIR
        )

    def test_valid_custom_upload_dir_is_preserved(self) -> None:
        custom = _TEST_ROOT / "custom uploads"
        self.assertEqual(self._resolve_in_child(str(custom)), custom.resolve())
        self.assertTrue(custom.is_dir())


class UploadPathResolutionTests(unittest.TestCase):
    """Names that escape the upload root must never resolve to a path."""

    def test_paths_outside_upload_dir_are_rejected(self) -> None:
        outside = _TEST_ROOT / "outside-secret.txt"
        outside.write_text("do not serve", encoding="utf-8")
        candidates = [
            "",
            ".",
            "..",
            "../outside-secret.txt",
            "../../outside-secret.txt",
            "..\\outside-secret.txt",
            str(outside.resolve()),
            f"avatars/../../outside-secret.txt",
        ]
        for name in candidates:
            with self.subTest(name=name):
                self.assertIsNone(upload_routes.resolve_upload_path(name))
        self.assertTrue(outside.is_file())

    def test_avatar_asset_paths_outside_dir_are_rejected(self) -> None:
        outside = _TEST_ROOT / "outside-avatar.png"
        outside.write_bytes(PNG_BYTES)
        candidates = [
            "",
            ".",
            "..",
            "../outside-avatar.png",
            "..\\outside-avatar.png",
            str(outside.resolve()),
        ]
        for name in candidates:
            with self.subTest(name=name):
                self.assertIsNone(avatar_routes._avatar_asset_path(name))
        self.assertTrue(outside.is_file())


class UploadRouteSecurityTests(unittest.TestCase):
    """Serving/deleting images requires ownership and stays inside root."""

    def test_normal_upload_serve_delete_cycle(self) -> None:
        client = _authenticated_client()
        result = client.post(
            "/upload/image",
            files={"file": ("holiday.png", PNG_BYTES, "image/png")},
        )
        self.assertEqual(result.status_code, 200, result.text)
        filename = result.json()["filename"]
        stored = (upload_routes.UPLOAD_DIR / filename).resolve()
        self.assertTrue(stored.is_file())
        self.assertEqual(stored.parent, upload_routes.UPLOAD_DIR)

        response = client.get(f"/uploads/{filename}")
        self.assertEqual(response.status_code, 200)
        with Image.open(io.BytesIO(response.content)) as served:
            self.assertEqual(served.format, "PNG")
            self.assertEqual(served.size, (4, 4))

        deleted = client.delete(f"/upload/image/{filename}")
        self.assertEqual(deleted.status_code, 200, deleted.text)
        self.assertFalse(stored.exists())
        self.assertEqual(client.get(f"/uploads/{filename}").status_code, 404)

    def test_uploads_require_authentication(self) -> None:
        anonymous = TestClient(backend_main.app)
        upload = anonymous.post(
            "/upload/image",
            files={"file": ("holiday.png", PNG_BYTES, "image/png")},
        )
        self.assertEqual(upload.status_code, 401)
        self.assertEqual(anonymous.get("/uploads/anything.png").status_code, 401)

    def test_serve_and_delete_reject_traversal_names(self) -> None:
        client = _authenticated_client()
        outside = _TEST_ROOT / "outside-secret.txt"
        outside.write_text("do not serve", encoding="utf-8")
        candidates = [
            "../outside-secret.txt",
            "..\\outside-secret.txt",
            str(outside.resolve()),
        ]
        for name in candidates:
            with self.subTest(name=name):
                encoded = quote(name, safe="")
                self.assertEqual(
                    client.get(f"/uploads/{encoded}").status_code, 404
                )
                self.assertEqual(
                    client.delete(f"/upload/image/{encoded}").status_code,
                    404,
                )
        self.assertTrue(outside.is_file())

    def test_files_without_database_records_are_not_served(self) -> None:
        client = _authenticated_client()
        orphan = upload_routes.UPLOAD_DIR / "orphan.png"
        orphan.write_bytes(PNG_BYTES)
        try:
            self.assertEqual(client.get("/uploads/orphan.png").status_code, 404)
        finally:
            orphan.unlink(missing_ok=True)

    def test_other_users_cannot_serve_or_delete_uploads(self) -> None:
        owner = _authenticated_client()
        result = owner.post(
            "/upload/image",
            files={"file": ("private.png", PNG_BYTES, "image/png")},
        )
        self.assertEqual(result.status_code, 200, result.text)
        filename = result.json()["filename"]

        other = _authenticated_client()
        self.assertEqual(other.get(f"/uploads/{filename}").status_code, 404)
        self.assertEqual(
            other.delete(f"/upload/image/{filename}").status_code, 404
        )
        self.assertEqual(owner.get(f"/uploads/{filename}").status_code, 200)

        self.assertEqual(
            owner.delete(f"/upload/image/{filename}").status_code, 200
        )


class AvatarAssetSecurityTests(unittest.TestCase):
    """Avatar asset names are server-generated and confined to AVATAR_DIR."""

    def setUp(self) -> None:
        self.client = _authenticated_client()
        self.avatar_id = _create_avatar(self.client)

    def tearDown(self) -> None:
        self.client.delete(f"/avatar/{self.avatar_id}")

    def test_normal_mesh_upload_and_delete(self) -> None:
        result = _upload_avatar_asset(
            self.client, self.avatar_id, "mesh", "body.obj", MESH_BYTES
        )
        self.assertEqual(result.status_code, 200, result.text)
        payload = result.json()
        self.assertEqual(payload["status"], "uploaded")
        self.assertTrue(payload["filename"].startswith("mesh_"))
        stored = (avatar_routes.AVATAR_DIR / payload["filename"]).resolve()
        self.assertTrue(stored.is_file())
        self.assertTrue(stored.is_relative_to(avatar_routes.AVATAR_DIR))

        served = self.client.get(f"/uploads/avatars/{payload['filename']}")
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served.content, MESH_BYTES)

        deleted = self.client.delete(f"/avatar/{self.avatar_id}")
        self.assertEqual(deleted.status_code, 200, deleted.text)
        self.assertFalse(stored.exists())
        self.assertEqual(
            self.client.get(f"/uploads/avatars/{payload['filename']}").status_code,
            404,
        )

    def test_normal_texture_and_garment_uploads(self) -> None:
        texture = _upload_avatar_asset(
            self.client, self.avatar_id, "texture", "fabric.png", PNG_BYTES
        )
        self.assertEqual(texture.status_code, 200, texture.text)
        self.assertTrue(texture.json()["filename"].startswith("texture_"))
        self.assertTrue(
            (
                avatar_routes.AVATAR_DIR / texture.json()["filename"]
            ).resolve().is_file()
        )

        garment = _upload_avatar_asset(
            self.client, self.avatar_id, "garment", "jacket.png", PNG_BYTES
        )
        self.assertEqual(garment.status_code, 200, garment.text)
        self.assertTrue(garment.json()["filename"].startswith("garment_"))
        self.assertTrue(
            (
                avatar_routes.AVATAR_DIR / garment.json()["filename"]
            ).resolve().is_file()
        )

    def test_traversal_asset_types_are_rejected_without_writes(self) -> None:
        before = _snapshot_outside_avatar_dir()
        candidates = [
            "../../evil",
            "..\\..\\evil",
            "../evil",
            "mesh/../../evil",
            "/tmp/evil",
            "C:\\evil",
            "script",
            "",
            " mesh ",
        ]
        for asset_type in candidates:
            with self.subTest(asset_type=asset_type):
                result = _upload_avatar_asset(
                    self.client, self.avatar_id, asset_type, "photo.png", PNG_BYTES
                )
                self.assertEqual(result.status_code, 400, result.text)

        after = _snapshot_outside_avatar_dir()
        self.assertEqual(before, after)
        avatar = self.client.get(f"/avatar/{self.avatar_id}")
        self.assertEqual(avatar.status_code, 200)
        self.assertEqual(avatar.json()["assets"], [])

    def test_asset_type_extension_rules_are_preserved(self) -> None:
        mesh = _upload_avatar_asset(
            self.client, self.avatar_id, "mesh", "photo.png", PNG_BYTES
        )
        self.assertEqual(mesh.status_code, 400)

        texture = _upload_avatar_asset(
            self.client, self.avatar_id, "texture", "body.obj", MESH_BYTES
        )
        self.assertEqual(texture.status_code, 400)

    def test_delete_ignores_filenames_outside_avatar_dir(self) -> None:
        # One level above AVATAR_DIR is outside the asset directory but still
        # inside the upload root; a naive join would delete this file.
        outside = avatar_routes.AVATAR_DIR.parent / "outside-avatar.png"
        outside.write_bytes(PNG_BYTES)

        legitimate = _upload_avatar_asset(
            self.client, self.avatar_id, "texture", "inside.png", PNG_BYTES
        )
        self.assertEqual(legitimate.status_code, 200, legitimate.text)
        legitimate_path = avatar_routes.AVATAR_DIR / legitimate.json()["filename"]
        self.assertTrue(legitimate_path.is_file())

        # A compromised row must not let avatar deletion escape AVATAR_DIR.
        with SessionLocal() as db:
            db.add(
                AvatarAssetRecord(
                    avatar_id=self.avatar_id,
                    filename="../outside-avatar.png",
                    mime_type="image/png",
                    size=len(PNG_BYTES),
                    uploaded_at="2026-01-01T00:00:00Z",
                    generated=False,
                )
            )
            db.commit()

        deleted = self.client.delete(f"/avatar/{self.avatar_id}")
        self.assertEqual(deleted.status_code, 200, deleted.text)

        self.assertTrue(outside.is_file())
        self.assertFalse(legitimate_path.exists())
        self.assertEqual(self.client.get(f"/avatar/{self.avatar_id}").status_code, 404)

    def test_avatar_assets_are_isolated_between_users(self) -> None:
        asset = _upload_avatar_asset(
            self.client, self.avatar_id, "texture", "fabric.png", PNG_BYTES
        )
        self.assertEqual(asset.status_code, 200, asset.text)
        filename = asset.json()["filename"]

        other = _authenticated_client()
        self.assertEqual(other.get(f"/avatar/{self.avatar_id}").status_code, 404)
        self.assertEqual(
            other.get(f"/uploads/avatars/{filename}").status_code, 404
        )
        self.assertEqual(
            _upload_avatar_asset(
                other, self.avatar_id, "texture", "fabric.png", PNG_BYTES
            ).status_code,
            404,
        )
        self.assertEqual(other.delete(f"/avatar/{self.avatar_id}").status_code, 404)
        self.assertEqual(
            self.client.get(f"/uploads/avatars/{filename}").status_code, 200
        )


if __name__ == "__main__":
    unittest.main()
