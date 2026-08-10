"""In-memory append-only storage for experiment lifecycle events."""

from threading import Lock
from typing import Protocol
from uuid import UUID

from privatemesh_api.events.models import (
    ExperimentEvent,
    ExperimentEventType,
)


class EventRepository(Protocol):
    """Persistence contract required by the event service."""

    def append(
        self,
        experiment_id: UUID,
        event_type: ExperimentEventType,
        data: dict[str, object] | None = None,
    ) -> ExperimentEvent:
        """Append and return the next event in an experiment stream."""
        ...

    def list_for_experiment(
        self,
        experiment_id: UUID,
        *,
        after_sequence: int = 0,
    ) -> list[ExperimentEvent]:
        """Return events occurring after a sequence number."""
        ...


class InMemoryEventRepository:
    """Store ordered event streams for active experiments."""

    def __init__(self) -> None:
        self._events: dict[UUID, list[ExperimentEvent]] = {}
        self._lock = Lock()

    def append(
        self,
        experiment_id: UUID,
        event_type: ExperimentEventType,
        data: dict[str, object] | None = None,
    ) -> ExperimentEvent:
        """Append and return the next event in an experiment stream."""

        with self._lock:
            stream = self._events.setdefault(
                experiment_id,
                [],
            )

            event = ExperimentEvent(
                sequence=len(stream) + 1,
                experiment_id=experiment_id,
                type=event_type,
                data=data or {},
            )

            stream.append(event)

            return event

    def list_for_experiment(
        self,
        experiment_id: UUID,
        *,
        after_sequence: int = 0,
    ) -> list[ExperimentEvent]:
        """Return events occurring after a sequence number."""

        with self._lock:
            return [
                event.model_copy(deep=True)
                for event in self._events.get(
                    experiment_id,
                    [],
                )
                if event.sequence > after_sequence
            ]

    def clear(self) -> None:
        """Remove all events, primarily for isolated tests."""

        with self._lock:
            self._events.clear()
