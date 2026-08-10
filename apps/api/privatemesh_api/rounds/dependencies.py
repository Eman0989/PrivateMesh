"""Dependency providers for federated training rounds."""

from privatemesh_api.clients.dependencies import client_service
from privatemesh_api.events.dependencies import event_service
from privatemesh_api.experiments.dependencies import experiment_service
from privatemesh_api.rounds.service import RoundService
from privatemesh_api.rounds.sqlite_repository import (
    SQLiteRoundRepository,
)
from privatemesh_api.storage.runtime import database

round_repository = SQLiteRoundRepository(database)

round_service = RoundService(
    round_repository,
    experiment_service,
    client_service,
    event_service,
)


def get_round_service() -> RoundService:
    """Return the shared training-round service."""

    return round_service
