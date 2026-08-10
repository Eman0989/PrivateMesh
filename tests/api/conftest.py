"""Shared isolation for API persistence and coordination tests."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory

# Ordinary backend tests must never inherit a developer's Redis configuration.
# Tests that intentionally exercise Redis selection can set the environment
# themselves after this bootstrap has run.
os.environ.pop("PRIVATEMESH_REDIS_URL", None)

_test_database_directory = TemporaryDirectory(prefix="privatemesh-tests-")

os.environ["PRIVATEMESH_DATABASE_PATH"] = str(
    Path(_test_database_directory.name) / "privatemesh.db"
)
