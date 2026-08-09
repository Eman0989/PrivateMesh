"""Dependency providers for the federated client API."""

from privatemesh_api.clients.repository import InMemoryClientRepository
from privatemesh_api.clients.service import ClientService
from privatemesh_api.events.dependencies import event_service
from privatemesh_api.experiments.dependencies import experiment_service

client_repository = InMemoryClientRepository()
client_service = ClientService(
    client_repository,
    experiment_service,
    event_service,
)


def get_client_service() -> ClientService:
    """Return the shared federated client service."""

    return client_service
