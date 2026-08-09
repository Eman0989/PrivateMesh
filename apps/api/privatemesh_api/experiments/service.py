"""Application service for federated experiments."""

from datetime import UTC, datetime
from uuid import UUID

from privatemesh_api.events.models import ExperimentEventType
from privatemesh_api.events.service import EventService
from privatemesh_api.experiments.errors import (
    ExperimentNotFoundError,
    ExperimentStateError,
)
from privatemesh_api.experiments.models import (
    Experiment,
    ExperimentCreate,
    ExperimentStatus,
)
from privatemesh_api.experiments.repository import (
    InMemoryExperimentRepository,
)


class ExperimentService:
    """Coordinate experiment creation and lifecycle operations."""

    def __init__(
        self,
        repository: InMemoryExperimentRepository,
        event_service: EventService | None = None,
    ) -> None:
        self._repository = repository
        self._event_service = event_service

    def create(
        self,
        payload: ExperimentCreate,
    ) -> Experiment:
        """Create a draft experiment."""

        experiment = Experiment.from_create(payload)
        created = self._repository.create(experiment)

        if self._event_service is not None:
            self._event_service.publish(
                created.id,
                ExperimentEventType.EXPERIMENT_CREATED,
                {
                    "name": created.name,
                    "rounds": created.rounds,
                    "aggregation_strategy": (created.aggregation_strategy.value),
                },
            )

        return created

    def list_all(self) -> list[Experiment]:
        """Return all experiments."""

        return self._repository.list_all()

    def get(
        self,
        experiment_id: UUID,
    ) -> Experiment:
        """Return an experiment or raise a domain error."""

        experiment = self._repository.get(experiment_id)

        if experiment is None:
            raise ExperimentNotFoundError(f"Experiment {experiment_id} was not found.")

        return experiment

    def start(
        self,
        experiment_id: UUID,
    ) -> Experiment:
        """Open a draft experiment for client registration."""

        experiment = self.get(experiment_id)

        if experiment.status != ExperimentStatus.DRAFT:
            raise ExperimentStateError(
                f"Only draft experiments can be started. Current status: {experiment.status}."
            )

        updated = experiment.model_copy(
            update={
                "status": ExperimentStatus.WAITING_FOR_CLIENTS,
            }
        )

        saved = self._repository.save(updated)

        if self._event_service is not None:
            self._event_service.publish(
                saved.id,
                ExperimentEventType.EXPERIMENT_STARTED,
                {
                    "status": saved.status.value,
                },
            )

        return saved

    def begin_training(
        self,
        experiment_id: UUID,
    ) -> Experiment:
        """Move registration into active federated training."""

        experiment = self.get(experiment_id)

        if experiment.status != ExperimentStatus.WAITING_FOR_CLIENTS:
            raise ExperimentStateError(
                "Training can only begin while the experiment is waiting for clients."
            )

        updated = experiment.model_copy(
            update={
                "status": ExperimentStatus.RUNNING,
                "started_at": datetime.now(UTC),
            }
        )

        return self._repository.save(updated)

    def complete_training(
        self,
        experiment_id: UUID,
    ) -> Experiment:
        """Mark a running experiment as completed."""

        experiment = self.get(experiment_id)

        if experiment.status != ExperimentStatus.RUNNING:
            raise ExperimentStateError("Only running experiments can be completed.")

        updated = experiment.model_copy(
            update={
                "status": ExperimentStatus.COMPLETED,
                "completed_at": datetime.now(UTC),
            }
        )

        saved = self._repository.save(updated)

        if self._event_service is not None:
            self._event_service.publish(
                saved.id,
                ExperimentEventType.EXPERIMENT_COMPLETED,
                {
                    "status": saved.status.value,
                    "completed_at": (
                        saved.completed_at.isoformat() if saved.completed_at is not None else None
                    ),
                },
            )

        return saved
