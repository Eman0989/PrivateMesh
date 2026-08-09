"""Dependency providers for the experiment API."""

from privatemesh_api.events.dependencies import event_service
from privatemesh_api.experiments.repository import (
    InMemoryExperimentRepository,
)
from privatemesh_api.experiments.service import ExperimentService

experiment_repository = InMemoryExperimentRepository()
experiment_service = ExperimentService(
    experiment_repository,
    event_service,
)


def get_experiment_service() -> ExperimentService:
    """Return the shared experiment application service."""

    return experiment_service
