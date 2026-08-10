"""Dependency providers for live experiment events."""

from privatemesh_api.coordination.dependencies import (
    runtime_event_coordinator,
)
from privatemesh_api.events.service import EventService
from privatemesh_api.events.sqlite_repository import (
    SQLiteEventRepository,
)
from privatemesh_api.storage.runtime import database

event_repository = SQLiteEventRepository(database)
event_service = EventService(
    event_repository,
    runtime_event_coordinator,
)


def get_event_service() -> EventService:
    """Return the shared experiment event service."""

    return event_service
