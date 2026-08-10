"""Shared isolation for API persistence tests."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory

_test_database_directory = TemporaryDirectory(prefix="privatemesh-tests-")

os.environ["PRIVATEMESH_DATABASE_PATH"] = str(
    Path(_test_database_directory.name) / "privatemesh.db"
)
