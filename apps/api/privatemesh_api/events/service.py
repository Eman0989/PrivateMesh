"""Application service for experiment lifecycle events."""

from uuid import UUID

from privatemesh_api.events.models import (
    ExperimentEvent,
    ExperimentEventType,
)
from privatemesh_api.events.repository import (
    InMemoryEventRepository,
)


class EventService:
    """Publish and retrieve ordered experiment events."""

    def __init__(
        self,
        repository: InMemoryEventRepository,
    ) -> None:
        self._repository = repository

    def publish(
        self,
        experiment_id: UUID,
        event_type: ExperimentEventType,
        data: dict[str, object] | None = None,
    ) -> ExperimentEvent:
        """Append one event to an experiment stream."""

        return self._repository.append(
            experiment_id,
            event_type,
            data,
        )

    def list_events(
        self,
        experiment_id: UUID,
        *,
        after_sequence: int = 0,
    ) -> list[ExperimentEvent]:
        """Return events after the requested sequence."""

        return self._repository.list_for_experiment(
            experiment_id,
            after_sequence=after_sequence,
        )
