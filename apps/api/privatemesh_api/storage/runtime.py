"""Shared persistent database used by runtime repositories."""

from privatemesh_api.storage.config import get_database_path
from privatemesh_api.storage.sqlite import SQLiteDatabase

database = SQLiteDatabase(get_database_path())
