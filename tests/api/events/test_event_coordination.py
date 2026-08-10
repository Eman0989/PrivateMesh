"""Tests for durable-event runtime coordination."""

from uuid import UUID, uuid4

from privatemesh_api.coordination.events import (
    EventNotification,
)
from privatemesh_api.events.models import (
    ExperimentEventType,
)
from privatemesh_api.events.repository import (
    InMemoryEventRepository,
)
from privatemesh_api.events.service import EventService


class PersistenceCheckingCoordinator:
    """Record notifications and verify durable state already exists."""

    def __init__(
        self,
        repository: InMemoryEventRepository,
    ) -> None:
        self._repository = repository
        self.notifications: list[EventNotification] = []

    def notify(
        self,
        notification: EventNotification,
    ) -> None:
        """Require the notified sequence to already exist durably."""

        persisted = self._repository.list_for_experiment(notification.experiment_id)

        assert persisted
        assert persisted[-1].sequence == notification.sequence

        self.notifications.append(notification)


def test_event_is_persisted_before_runtime_notification() -> None:
    """Runtime wake-ups must happen only after durable event append."""

    repository = InMemoryEventRepository()
    coordinator = PersistenceCheckingCoordinator(repository)
    service = EventService(
        repository,
        coordinator,
    )
    experiment_id: UUID = uuid4()

    event = service.publish(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
        {
            "name": "Coordinated experiment",
        },
    )

    assert coordinator.notifications == [
        EventNotification(
            experiment_id=experiment_id,
            sequence=event.sequence,
        )
    ]


def test_event_service_still_supports_no_coordinator() -> None:
    """Standalone EventService use should remain backwards compatible."""

    repository = InMemoryEventRepository()
    service = EventService(repository)
    experiment_id = uuid4()

    event = service.publish(
        experiment_id,
        ExperimentEventType.EXPERIMENT_STARTED,
    )

    persisted = repository.list_for_experiment(experiment_id)

    assert [item.sequence for item in persisted] == [event.sequence]
