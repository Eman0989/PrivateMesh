"""Application service for federated experiments."""

from uuid import UUID

from privatemesh_api.experiments.errors import (
    ExperimentNotFoundError,
    ExperimentStateError,
)
from privatemesh_api.experiments.models import (
    Experiment,
    ExperimentCreate,
    ExperimentStatus,
)
from privatemesh_api.experiments.repository import InMemoryExperimentRepository


class ExperimentService:
    """Coordinate experiment creation and lifecycle operations."""

    def __init__(self, repository: InMemoryExperimentRepository) -> None:
        self._repository = repository

    def create(self, payload: ExperimentCreate) -> Experiment:
        """Create and store a new draft experiment."""

        experiment = Experiment.from_create(payload)
        return self._repository.create(experiment)

    def list_all(self) -> list[Experiment]:
        """Return all stored experiments."""

        return self._repository.list_all()

    def get(self, experiment_id: UUID) -> Experiment:
        """Return an experiment or raise a domain error."""

        experiment = self._repository.get(experiment_id)

        if experiment is None:
            raise ExperimentNotFoundError(f"Experiment {experiment_id} was not found.")

        return experiment

    def start(self, experiment_id: UUID) -> Experiment:
        """Open a draft experiment for client registration."""

        experiment = self.get(experiment_id)

        if experiment.status != ExperimentStatus.DRAFT:
            raise ExperimentStateError(
                f"Only draft experiments can be started. Current status: {experiment.status}."
            )

        updated_experiment = experiment.model_copy(
            update={
                "status": ExperimentStatus.WAITING_FOR_CLIENTS,
            }
        )

        return self._repository.save(updated_experiment)
