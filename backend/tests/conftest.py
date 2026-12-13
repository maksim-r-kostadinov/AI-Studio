"""Shared test configuration.

The upload directory is configured before any test module imports the
application, so every route uses the same temporary directory. The existing
security tests may also be run standalone; they fall back to their own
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

_TEST_UPLOAD_DIR = Path(tempfile.mkdtemp(prefix="ai-studio-backend-tests-"))
os.environ["UPLOAD_DIR"] = str(_TEST_UPLOAD_DIR)
os.environ["USE_R2"] = "false"


def pytest_sessionfinish(session, exitstatus) -> None:  # noqa: ANN001
    shutil.rmtree(_TEST_UPLOAD_DIR, ignore_errors=True)
