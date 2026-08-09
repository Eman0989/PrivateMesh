"""Application service for federated client registration."""

from datetime import UTC, datetime
from uuid import UUID

from privatemesh_api.clients.errors import (
    ClientNotFoundError,
    ClientRegistrationClosedError,
    ClientStateError,
    DuplicateClientError,
)
from privatemesh_api.clients.models import (
    ClientReadiness,
    ClientRegister,
    ClientStatus,
    FederatedClient,
)
from privatemesh_api.clients.repository import InMemoryClientRepository
from privatemesh_api.events.models import ExperimentEventType
from privatemesh_api.events.service import EventService
from privatemesh_api.experiments.models import ExperimentStatus
from privatemesh_api.experiments.service import ExperimentService


class ClientService:
    """Coordinate federated client registration and readiness."""

    def __init__(
        self,
        repository: InMemoryClientRepository,
        experiment_service: ExperimentService,
        event_service: EventService | None = None,
    ) -> None:
        self._repository = repository
        self._experiment_service = experiment_service
        self._event_service = event_service

    def register(
        self,
        experiment_id: UUID,
        payload: ClientRegister,
    ) -> FederatedClient:
        """Register a client with an experiment accepting participants."""

        experiment = self._experiment_service.get(experiment_id)

        if experiment.status != ExperimentStatus.WAITING_FOR_CLIENTS:
            raise ClientRegistrationClosedError(
                "Clients may only register while an experiment is waiting for clients."
            )

        existing_client = self._repository.find_by_key(
            experiment_id,
            payload.client_key,
        )

        if existing_client is not None:
            raise DuplicateClientError(f"Client key '{payload.client_key}' is already registered.")

        client = FederatedClient.from_register(
            experiment_id,
            payload,
        )

        created = self._repository.create(client)

        if self._event_service is not None:
            self._event_service.publish(
                experiment_id,
                ExperimentEventType.CLIENT_REGISTERED,
                {
                    "client_id": str(created.id),
                    "display_name": created.display_name,
                    "organization": created.organization,
                    "dataset_size": created.dataset_size,
                },
            )

        return created

    def list_for_experiment(
        self,
        experiment_id: UUID,
    ) -> list[FederatedClient]:
        """Return all clients registered with an experiment."""

        self._experiment_service.get(experiment_id)
        return self._repository.list_for_experiment(experiment_id)

    def get(
        self,
        experiment_id: UUID,
        client_id: UUID,
    ) -> FederatedClient:
        """Return a client belonging to the requested experiment."""

        self._experiment_service.get(experiment_id)
        client = self._repository.get(client_id)

        if client is None or client.experiment_id != experiment_id:
            raise ClientNotFoundError(
                f"Client {client_id} was not found in experiment {experiment_id}."
            )

        return client

    def mark_ready(
        self,
        experiment_id: UUID,
        client_id: UUID,
    ) -> FederatedClient:
        """Mark a connected client as ready for training."""

        client = self.get(experiment_id, client_id)

        if client.status != ClientStatus.CONNECTED:
            raise ClientStateError(
                f"Only connected clients can become ready. Current status: {client.status}."
            )

        now = datetime.now(UTC)
        updated_client = client.model_copy(
            update={
                "status": ClientStatus.READY,
                "ready_at": now,
                "last_seen_at": now,
            }
        )

        saved = self._repository.save(updated_client)

        if self._event_service is not None:
            self._event_service.publish(
                experiment_id,
                ExperimentEventType.CLIENT_READY,
                {
                    "client_id": str(saved.id),
                    "display_name": saved.display_name,
                    "organization": saved.organization,
                },
            )

        return saved

    def readiness(self, experiment_id: UUID) -> ClientReadiness:
        """Calculate current client readiness for an experiment."""

        experiment = self._experiment_service.get(experiment_id)
        clients = self._repository.list_for_experiment(experiment_id)

        connected_clients = sum(client.status == ClientStatus.CONNECTED for client in clients)
        ready_clients = sum(client.status == ClientStatus.READY for client in clients)

        return ClientReadiness(
            experiment_id=experiment_id,
            total_clients=len(clients),
            connected_clients=connected_clients,
            ready_clients=ready_clients,
            minimum_clients=experiment.minimum_clients,
            minimum_reached=ready_clients >= experiment.minimum_clients,
        )

    def mark_training(
        self,
        experiment_id: UUID,
        client_id: UUID,
    ) -> FederatedClient:
        """Move a ready client into local training."""

        client = self.get(experiment_id, client_id)

        if client.status != ClientStatus.READY:
            raise ClientStateError(
                f"Only ready clients can begin training. Current status: {client.status}."
            )

        updated_client = client.model_copy(
            update={
                "status": ClientStatus.TRAINING,
                "last_seen_at": datetime.now(UTC),
            }
        )

        return self._repository.save(updated_client)

    def mark_submitted(
        self,
        experiment_id: UUID,
        client_id: UUID,
    ) -> FederatedClient:
        """Mark a training client as having submitted its update."""

        client = self.get(experiment_id, client_id)

        if client.status != ClientStatus.TRAINING:
            raise ClientStateError(
                f"Only training clients can submit a model update. Current status: {client.status}."
            )

        updated_client = client.model_copy(
            update={
                "status": ClientStatus.SUBMITTED,
                "last_seen_at": datetime.now(UTC),
            }
        )

        return self._repository.save(updated_client)

    def prepare_next_round(
        self,
        experiment_id: UUID,
        client_id: UUID,
    ) -> FederatedClient:
        """Return a submitted client to ready status."""

        client = self.get(experiment_id, client_id)

        if client.status != ClientStatus.SUBMITTED:
            raise ClientStateError(
                "Only clients that submitted an update can "
                "prepare for the next round. "
                f"Current status: {client.status}."
            )

        now = datetime.now(UTC)

        updated_client = client.model_copy(
            update={
                "status": ClientStatus.READY,
                "ready_at": now,
                "last_seen_at": now,
            }
        )

        return self._repository.save(updated_client)
