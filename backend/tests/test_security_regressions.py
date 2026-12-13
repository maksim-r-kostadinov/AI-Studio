"""Security regression tests for upload paths and avatar asset handling.

Run from ``backend/`` with the project venv:

    .venv\\Scripts\\python.exe -m unittest discover -s tests -v

These tests use the standard library (no pytest/httpx dependency). The tests
that cover configuration changes run a short-lived child interpreter so the
module-level ``UPLOAD_DIR`` is imported under each environment value.
"""

from __future__ import annotations

import asyncio
import io
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

_TEST_ROOT = Path(tempfile.mkdtemp(prefix="ai-studio-security-tests-"))
# Respect the shared directory configured by conftest.py when pytest is used;
# fall back to this module's own root when the file is run directly.
_TEST_UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR") or (_TEST_ROOT / "uploads"))
os.environ["UPLOAD_DIR"] = str(_TEST_UPLOAD_DIR)
os.environ["USE_R2"] = "false"

from fastapi import HTTPException  # noqa: E402
from PIL import Image  # noqa: E402
from starlette.datastructures import Headers, UploadFile  # noqa: E402

import main as backend_main  # noqa: E402
from api.routes import avatar as avatar_routes  # noqa: E402
from api.routes import upload as upload_routes  # noqa: E402

_DEFAULT_UPLOAD_DIR = (BACKEND_DIR / "uploads").resolve()


def _png_bytes() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (4, 4), (220, 40, 40)).save(buffer, format="PNG")
    return buffer.getvalue()


PNG_BYTES = _png_bytes()
MESH_BYTES = b"o Box\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"


def _upload_file(filename: str, content: bytes, content_type: str) -> UploadFile:
    return UploadFile(
        io.BytesIO(content),
        filename=filename,
        headers=Headers({"content-type": content_type}),
    )


def _create_avatar() -> str:
    response = asyncio.run(
        avatar_routes.create_avatar(
            avatar_routes.AvatarCreateRequest(
                name="Security test",
                measurements=avatar_routes.AvatarMeasurements(
                    bust=90,
                    waist=70,
                    hips=95,
                    height=170,
                    shoulderWidth=40,
                    chestDepth=20,
                ),
            )
        )
    )
    return response.avatarId


def _upload_avatar_asset(avatar_id: str, asset_type: str, filename: str, content: bytes):
    return asyncio.run(
        avatar_routes.upload_avatar_assets(
            avatar_id,
            _upload_file(filename, content, "application/octet-stream"),
            asset_type,
        )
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


class UploadRouteSecurityTests(unittest.TestCase):
    """Serving/deleting images must stay inside the configured upload root."""

    def test_normal_upload_serve_delete_cycle(self) -> None:
        result = asyncio.run(
            upload_routes.upload_image(
                _upload_file("holiday.png", PNG_BYTES, "image/png"), None
            )
        )
        filename = result["filename"]
        stored = (upload_routes.UPLOAD_DIR / filename).resolve()
        self.assertTrue(stored.is_file())
        self.assertEqual(stored.parent, upload_routes.UPLOAD_DIR)

        response = asyncio.run(backend_main.serve_upload(filename))
        self.assertEqual(Path(response.path).resolve(), stored)

        asyncio.run(upload_routes.delete_image(filename))
        self.assertFalse(stored.exists())

    def test_serve_rejects_paths_outside_upload_dir(self) -> None:
        outside = _TEST_ROOT / "outside-secret.txt"
        outside.write_text("do not serve", encoding="utf-8")
        candidates = [
            "../outside-secret.txt",
            "../../outside-secret.txt",
            "..\\outside-secret.txt",
            str(outside.resolve()),
        ]
        for name in candidates:
            with self.subTest(name=name):
                with self.assertRaises(HTTPException) as raised:
                    asyncio.run(backend_main.serve_upload(name))
                self.assertEqual(raised.exception.status_code, 404)
        self.assertTrue(outside.is_file())

    def test_delete_rejects_paths_outside_upload_dir(self) -> None:
        outside = _TEST_ROOT / "outside-delete.txt"
        outside.write_text("do not delete", encoding="utf-8")
        candidates = [
            "../outside-delete.txt",
            "..\\outside-delete.txt",
            str(outside.resolve()),
        ]
        for name in candidates:
            with self.subTest(name=name):
                with self.assertRaises(HTTPException) as raised:
                    asyncio.run(upload_routes.delete_image(name))
                self.assertEqual(raised.exception.status_code, 404)
                self.assertTrue(outside.is_file())

        with self.assertRaises(HTTPException) as raised:
            asyncio.run(upload_routes.delete_image("main.py"))
        self.assertEqual(raised.exception.status_code, 404)
        self.assertTrue((BACKEND_DIR / "main.py").is_file())


class AvatarAssetSecurityTests(unittest.TestCase):
    """Avatar asset names are server-generated and confined to AVATAR_DIR."""

    def setUp(self) -> None:
        self.avatar_id = _create_avatar()

    def tearDown(self) -> None:
        avatar_routes.avatar_registry.pop(self.avatar_id, None)

    def test_normal_mesh_upload_and_delete(self) -> None:
        result = _upload_avatar_asset(
            self.avatar_id, "mesh", "body.obj", MESH_BYTES
        )
        self.assertEqual(result["status"], "uploaded")
        self.assertTrue(result["filename"].startswith("mesh_"))
        stored = (avatar_routes.AVATAR_DIR / result["filename"]).resolve()
        self.assertTrue(stored.is_file())
        self.assertTrue(stored.is_relative_to(avatar_routes.AVATAR_DIR))

        asyncio.run(avatar_routes.delete_avatar(self.avatar_id))
        self.assertFalse(stored.exists())
        self.assertNotIn(self.avatar_id, avatar_routes.avatar_registry)

    def test_normal_texture_and_garment_uploads(self) -> None:
        texture = _upload_avatar_asset(
            self.avatar_id, "texture", "fabric.png", PNG_BYTES
        )
        self.assertTrue(texture["filename"].startswith("texture_"))
        self.assertTrue(
            (avatar_routes.AVATAR_DIR / texture["filename"]).resolve().is_file()
        )

        garment = _upload_avatar_asset(
            self.avatar_id, "garment", "jacket.png", PNG_BYTES
        )
        self.assertTrue(garment["filename"].startswith("garment_"))
        self.assertTrue(
            (avatar_routes.AVATAR_DIR / garment["filename"]).resolve().is_file()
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
                with self.assertRaises(HTTPException) as raised:
                    _upload_avatar_asset(
                        self.avatar_id, asset_type, "photo.png", PNG_BYTES
                    )
                self.assertEqual(raised.exception.status_code, 400)

        after = _snapshot_outside_avatar_dir()
        self.assertEqual(before, after)
        self.assertEqual(avatar_routes.avatar_registry[self.avatar_id]["assets"], [])

    def test_asset_type_extension_rules_are_preserved(self) -> None:
        with self.assertRaises(HTTPException) as mesh_error:
            _upload_avatar_asset(self.avatar_id, "mesh", "photo.png", PNG_BYTES)
        self.assertEqual(mesh_error.exception.status_code, 400)

        with self.assertRaises(HTTPException) as texture_error:
            _upload_avatar_asset(self.avatar_id, "texture", "body.obj", MESH_BYTES)
        self.assertEqual(texture_error.exception.status_code, 400)

    def test_delete_ignores_filenames_outside_avatar_dir(self) -> None:
        outside = _TEST_ROOT / "outside-avatar.png"
        outside.write_bytes(PNG_BYTES)

        legitimate = _upload_avatar_asset(
            self.avatar_id, "texture", "inside.png", PNG_BYTES
        )
        legitimate_path = avatar_routes.AVATAR_DIR / legitimate["filename"]
        self.assertTrue(legitimate_path.is_file())

        avatar_routes.avatar_registry[self.avatar_id]["assets"].extend(
            [
                {"filename": "../outside-avatar.png"},
                {"filename": "..\\outside-avatar.png"},
                {"filename": str(outside.resolve())},
                {"filename": ""},
            ]
        )

        asyncio.run(avatar_routes.delete_avatar(self.avatar_id))

        self.assertTrue(outside.is_file())
        self.assertFalse(legitimate_path.exists())
        self.assertNotIn(self.avatar_id, avatar_routes.avatar_registry)


if __name__ == "__main__":
    unittest.main()
