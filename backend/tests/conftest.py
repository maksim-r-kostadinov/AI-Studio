"""Shared test configuration.

The upload directory and database URL are configured before any test module
imports the application, so every route uses the same temporary storage. The
existing security tests may also be run standalone; they fall back to their own
temporary root when this conftest is not active.
"""

from __future__ import annotations

import os
import shutil
import sys
import tempfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

_TEST_ROOT = Path(tempfile.mkdtemp(prefix="ai-studio-backend-tests-"))
_TEST_UPLOAD_DIR = _TEST_ROOT / "uploads"
_TEST_DB_PATH = _TEST_ROOT / "test.db"

os.environ["UPLOAD_DIR"] = str(_TEST_UPLOAD_DIR)
os.environ["USE_R2"] = "false"
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_PATH.as_posix()}"


def pytest_sessionfinish(session, exitstatus) -> None:  # noqa: ANN001
    shutil.rmtree(_TEST_ROOT, ignore_errors=True)
