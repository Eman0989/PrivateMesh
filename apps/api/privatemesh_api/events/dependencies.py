"""Dependency providers for live experiment events."""

from privatemesh_api.events.repository import (
    InMemoryEventRepository,
)
from privatemesh_api.events.service import EventService

event_repository = InMemoryEventRepository()
event_service = EventService(event_repository)


def get_event_service() -> EventService:
    """Return the shared experiment event service."""

    return event_service
