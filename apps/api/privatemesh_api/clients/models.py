"""Domain models for federated-learning clients."""

from datetime import UTC, datetime
from enum import StrEnum
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field


class ClientStatus(StrEnum):
    """Lifecycle states for a federated client."""

    CONNECTED = "connected"
    READY = "ready"
    TRAINING = "training"
    SUBMITTED = "submitted"
    DISCONNECTED = "disconnected"


class DeviceType(StrEnum):
    """Supported federated client environments."""

    BROWSER = "browser"
    SIMULATOR = "simulator"


class ClientRegister(BaseModel):
    """Information supplied when joining an experiment."""

    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    client_key: str = Field(min_length=3, max_length=100)
    display_name: str = Field(min_length=3, max_length=80)
    organization: str = Field(min_length=2, max_length=120)
    device_type: DeviceType = DeviceType.BROWSER
    dataset_size: int = Field(ge=1, le=100_000_000)
    feature_count: int = Field(default=12, ge=1, le=10_000)


class FederatedClient(BaseModel):
    """Stored representation of a federated client."""

    model_config = ConfigDict(frozen=True)

    id: UUID = Field(default_factory=uuid4)
    experiment_id: UUID
    client_key: str
    display_name: str
    organization: str
    device_type: DeviceType
    dataset_size: int
    feature_count: int
    status: ClientStatus = ClientStatus.CONNECTED
    connected_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    ready_at: datetime | None = None
    last_seen_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    @classmethod
    def from_register(
        cls,
        experiment_id: UUID,
        payload: ClientRegister,
    ) -> "FederatedClient":
        """Create a stored client from validated registration data."""

        return cls(
            experiment_id=experiment_id,
            **payload.model_dump(),
        )


class ClientReadiness(BaseModel):
    """Readiness summary for an experiment."""

    experiment_id: UUID
    total_clients: int
    connected_clients: int
    ready_clients: int
    minimum_clients: int
    minimum_reached: bool
