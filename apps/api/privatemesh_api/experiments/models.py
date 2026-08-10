"""Domain models for federated-learning experiments."""

from datetime import UTC, datetime
from enum import StrEnum
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, model_validator


class AggregationStrategy(StrEnum):
    """Supported global model aggregation strategies."""

    FEDAVG = "fedavg"
    COORDINATE_MEDIAN = "coordinate_median"
    TRIMMED_MEAN = "trimmed_mean"


class ExperimentStatus(StrEnum):
    """Lifecycle states for a federated experiment."""

    DRAFT = "draft"
    WAITING_FOR_CLIENTS = "waiting_for_clients"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


class ExperimentCreate(BaseModel):
    """Configuration supplied when creating an experiment."""

    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    name: str = Field(min_length=3, max_length=80)
    description: str | None = Field(default=None, max_length=500)
    rounds: int = Field(default=10, ge=1, le=1000)
    minimum_clients: int = Field(default=2, ge=2, le=100)
    local_epochs: int = Field(default=1, ge=1, le=100)
    learning_rate: float = Field(default=0.01, gt=0, le=1)
    aggregation_strategy: AggregationStrategy = AggregationStrategy.FEDAVG
    model_type: Literal["logistic_regression"] = "logistic_regression"
    dataset_type: Literal["synthetic_fraud"] = "synthetic_fraud"
    differential_privacy_enabled: bool = False
    clipping_norm: float = Field(default=1.0, gt=0)
    noise_multiplier: float = Field(default=0.8, ge=0)
    delta: float = Field(default=1e-5, gt=0, lt=1)
    secure_aggregation_enabled: bool = False
    secure_aggregation_mask_scale: float = Field(
        default=1.0,
        gt=0,
    )

    @model_validator(mode="after")
    def validate_aggregation_client_count(
        self,
    ) -> "ExperimentCreate":
        if (
            self.aggregation_strategy == AggregationStrategy.TRIMMED_MEAN
            and self.minimum_clients < 3
        ):
            raise ValueError("Trimmed mean requires at least 3 clients.")

        if (
            self.secure_aggregation_enabled
            and self.aggregation_strategy != AggregationStrategy.FEDAVG
        ):
            raise ValueError("Secure aggregation currently requires FedAvg.")

        return self


class Experiment(BaseModel):
    """Stored representation of a federated experiment."""

    model_config = ConfigDict(frozen=True)

    id: UUID = Field(default_factory=uuid4)
    name: str
    description: str | None = None
    rounds: int
    minimum_clients: int
    local_epochs: int
    learning_rate: float
    aggregation_strategy: AggregationStrategy
    model_type: Literal["logistic_regression"]
    dataset_type: Literal["synthetic_fraud"]
    differential_privacy_enabled: bool
    clipping_norm: float
    noise_multiplier: float
    delta: float
    secure_aggregation_enabled: bool
    secure_aggregation_mask_scale: float
    status: ExperimentStatus = ExperimentStatus.DRAFT
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    started_at: datetime | None = None
    completed_at: datetime | None = None

    @classmethod
    def from_create(cls, payload: ExperimentCreate) -> "Experiment":
        """Create a stored experiment from validated input."""

        return cls(**payload.model_dump())
