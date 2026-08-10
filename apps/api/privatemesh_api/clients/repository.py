"""Persistence abstractions for federated clients."""

from threading import RLock
from typing import Protocol
from uuid import UUID

from privatemesh_api.clients.models import FederatedClient


class ClientRepository(Protocol):
    """Persistence contract required by the client service."""

    def create(self, client: FederatedClient) -> FederatedClient:
        """Store and return a newly registered client."""
        ...

    def get(self, client_id: UUID) -> FederatedClient | None:
        """Return a client by identifier when it exists."""
        ...

    def find_by_key(
        self,
        experiment_id: UUID,
        client_key: str,
    ) -> FederatedClient | None:
        """Find a client key within one experiment."""
        ...

    def list_for_experiment(
        self,
        experiment_id: UUID,
    ) -> list[FederatedClient]:
        """Return clients belonging to one experiment."""
        ...

    def save(self, client: FederatedClient) -> FederatedClient:
        """Insert or replace a federated client."""
        ...


class InMemoryClientRepository:
    """Thread-safe in-memory storage for federated clients."""

    def __init__(self) -> None:
        self._clients: dict[UUID, FederatedClient] = {}
        self._lock = RLock()

    def create(self, client: FederatedClient) -> FederatedClient:
        """Store and return a newly registered client."""

        with self._lock:
            if client.id in self._clients:
                raise ValueError(f"Client {client.id} already exists.")

            self._clients[client.id] = client
            return client

    def get(self, client_id: UUID) -> FederatedClient | None:
        """Return a client by identifier when it exists."""

        with self._lock:
            return self._clients.get(client_id)

    def find_by_key(
        self,
        experiment_id: UUID,
        client_key: str,
    ) -> FederatedClient | None:
        """Find a client key within one experiment."""

        with self._lock:
            return next(
                (
                    client
                    for client in self._clients.values()
                    if client.experiment_id == experiment_id and client.client_key == client_key
                ),
                None,
            )

    def list_for_experiment(
        self,
        experiment_id: UUID,
    ) -> list[FederatedClient]:
        """Return clients belonging to one experiment."""

        with self._lock:
            clients = [
                client for client in self._clients.values() if client.experiment_id == experiment_id
            ]

            return sorted(
                clients,
                key=lambda client: client.connected_at,
            )

    def save(self, client: FederatedClient) -> FederatedClient:
        """Insert or replace a federated client."""

        with self._lock:
            self._clients[client.id] = client
            return client

    def clear(self) -> None:
        """Remove all clients, primarily for isolated tests."""

        with self._lock:
            self._clients.clear()
