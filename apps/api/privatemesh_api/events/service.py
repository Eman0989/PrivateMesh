"""Application service for experiment lifecycle events."""

from uuid import UUID

from privatemesh_api.coordination.events import (
    EventNotification,
    RuntimeEventCoordinator,
)
from privatemesh_api.events.models import (
    ExperimentEvent,
    ExperimentEventType,
)
from privatemesh_api.events.repository import (
    EventRepository,
)


class EventService:
    """Publish and retrieve ordered experiment events."""

    def __init__(
        self,
        repository: EventRepository,
        coordinator: RuntimeEventCoordinator | None = None,
    ) -> None:
        self._repository = repository
        self._coordinator = coordinator

    def publish(
        self,
        experiment_id: UUID,
        event_type: ExperimentEventType,
        data: dict[str, object] | None = None,
    ) -> ExperimentEvent:
        """Append one event to an experiment stream."""

        event = self._repository.append(
            experiment_id,
            event_type,
            data,
        )

        if self._coordinator is not None:
            self._coordinator.notify(
                EventNotification(
                    experiment_id=event.experiment_id,
                    sequence=event.sequence,
                )
            )

        return event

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
