"""Domain models for federated training rounds."""

from datetime import UTC, datetime
from enum import StrEnum
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field


class RoundStatus(StrEnum):
    """Lifecycle states for a federated training round."""

    COLLECTING_UPDATES = "collecting_updates"
    READY_TO_AGGREGATE = "ready_to_aggregate"
    AGGREGATING = "aggregating"
    COMPLETED = "completed"
    FAILED = "failed"


class LocalModelUpdateCreate(BaseModel):
    """Model update submitted by one federated client."""

    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False,
    )

    sample_count: int = Field(ge=1, le=100_000_000)
    weights: list[float] = Field(min_length=1, max_length=10_000)
    bias: float
    training_loss: float | None = Field(default=None, ge=0)
    training_accuracy: float | None = Field(default=None, ge=0, le=1)


class LocalModelUpdate(BaseModel):
    """Stored local model update for one training round."""

    model_config = ConfigDict(
        frozen=True,
        allow_inf_nan=False,
    )

    id: UUID = Field(default_factory=uuid4)
    experiment_id: UUID
    round_id: UUID
    client_id: UUID
    sample_count: int
    weights: tuple[float, ...]
    bias: float
    training_loss: float | None = None
    training_accuracy: float | None = None
    submitted_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    @classmethod
    def from_create(
        cls,
        experiment_id: UUID,
        round_id: UUID,
        client_id: UUID,
        payload: LocalModelUpdateCreate,
    ) -> "LocalModelUpdate":
        """Create a stored model update from validated client input."""

        return cls(
            experiment_id=experiment_id,
            round_id=round_id,
            client_id=client_id,
            sample_count=payload.sample_count,
            weights=tuple(payload.weights),
            bias=payload.bias,
            training_loss=payload.training_loss,
            training_accuracy=payload.training_accuracy,
        )


class SecureUpdateMetadata(BaseModel):
    """Public update metadata exposed during secure aggregation."""

    model_config = ConfigDict(frozen=True)

    id: UUID
    experiment_id: UUID
    round_id: UUID
    client_id: UUID
    sample_count: int
    training_loss: float | None = None
    training_accuracy: float | None = None
    submitted_at: datetime

    @classmethod
    def from_update(
        cls,
        update: LocalModelUpdate,
    ) -> "SecureUpdateMetadata":
        """Create a redacted public view of a stored update."""

        return cls(
            id=update.id,
            experiment_id=update.experiment_id,
            round_id=update.round_id,
            client_id=update.client_id,
            sample_count=update.sample_count,
            training_loss=update.training_loss,
            training_accuracy=update.training_accuracy,
            submitted_at=update.submitted_at,
        )


PublicModelUpdate = LocalModelUpdate | SecureUpdateMetadata


class TrainingRound(BaseModel):
    """Stored representation of one federated training round."""

    model_config = ConfigDict(frozen=True)

    id: UUID = Field(default_factory=uuid4)
    experiment_id: UUID
    round_number: int = Field(ge=1)
    participant_client_ids: tuple[UUID, ...]
    expected_updates: int = Field(ge=1)
    received_updates: int = Field(default=0, ge=0)
    model_dimension: int = Field(ge=1)
    status: RoundStatus = RoundStatus.COLLECTING_UPDATES
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    completed_at: datetime | None = None

    @classmethod
    def create(
        cls,
        experiment_id: UUID,
        round_number: int,
        participant_client_ids: list[UUID],
        model_dimension: int,
    ) -> "TrainingRound":
        """Create a round for a fixed set of participating clients."""

        if not participant_client_ids:
            raise ValueError("A training round requires at least one participating client.")

        return cls(
            experiment_id=experiment_id,
            round_number=round_number,
            participant_client_ids=tuple(participant_client_ids),
            expected_updates=len(participant_client_ids),
            model_dimension=model_dimension,
        )


class UpdateSubmissionResult(BaseModel):
    """Result returned after accepting one local model update."""

    update: PublicModelUpdate
    training_round: TrainingRound


class AggregatedModel(BaseModel):
    """Global model produced by one completed training round."""

    model_config = ConfigDict(
        frozen=True,
        allow_inf_nan=False,
    )

    id: UUID = Field(default_factory=uuid4)
    experiment_id: UUID
    round_id: UUID
    round_number: int = Field(ge=1)
    strategy: str
    total_sample_count: int = Field(ge=1)
    contributor_count: int = Field(ge=1)
    weights: tuple[float, ...]
    bias: float
    weighted_training_loss: float | None = None
    weighted_training_accuracy: float | None = None
    aggregated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
