"""Dependency providers for the federated client API."""

from privatemesh_api.clients.service import ClientService
from privatemesh_api.clients.sqlite_repository import (
    SQLiteClientRepository,
)
from privatemesh_api.events.dependencies import event_service
from privatemesh_api.experiments.dependencies import experiment_service
from privatemesh_api.storage.runtime import database

client_repository = SQLiteClientRepository(database)
client_service = ClientService(
    client_repository,
    experiment_service,
    event_service,
)


def get_client_service() -> ClientService:
    """Return the shared federated client service."""

    return client_service
