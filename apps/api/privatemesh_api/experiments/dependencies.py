"""Dependency providers for the experiment API."""

from privatemesh_api.events.dependencies import event_service
from privatemesh_api.experiments.service import ExperimentService
from privatemesh_api.experiments.sqlite_repository import (
    SQLiteExperimentRepository,
)
from privatemesh_api.storage.runtime import database

experiment_repository = SQLiteExperimentRepository(database)
experiment_service = ExperimentService(
    experiment_repository,
    event_service,
)


def get_experiment_service() -> ExperimentService:
    """Return the shared experiment application service."""

    return experiment_service
