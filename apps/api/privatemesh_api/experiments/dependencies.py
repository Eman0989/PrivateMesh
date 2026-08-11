"""Dependency providers for the experiment API."""

from privatemesh_api.coordination.dependencies import (
    runtime_event_coordinator,
)
from privatemesh_api.events.dependencies import event_service
from privatemesh_api.experiments.recovery import (
    ExperimentFailureRecoveryService,
)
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

experiment_failure_recovery_service = ExperimentFailureRecoveryService(
    database,
    runtime_event_coordinator,
)


def get_experiment_service() -> ExperimentService:
    """Return the shared experiment application service."""

    return experiment_service


def get_experiment_failure_recovery_service() -> ExperimentFailureRecoveryService:
    """Return the shared terminal failure recovery service."""

    return experiment_failure_recovery_service
