"""Configuration for PrivateMesh persistent storage."""

import os
from pathlib import Path

DATABASE_PATH_ENV = "PRIVATEMESH_DATABASE_PATH"
DEFAULT_DATABASE_PATH = Path(".privatemesh/privatemesh.db")


def get_database_path() -> Path:
    """Return the configured SQLite database path."""

    configured_path = os.getenv(DATABASE_PATH_ENV)

    if configured_path:
        return Path(configured_path).expanduser()

    return DEFAULT_DATABASE_PATH
