"""Domain models for live experiment events."""

from datetime import UTC, datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class ExperimentEventType(StrEnum):
    """Lifecycle events emitted by a federated experiment."""

    EXPERIMENT_CREATED = "experiment_created"
    EXPERIMENT_STARTED = "experiment_started"

    CLIENT_REGISTERED = "client_registered"
    CLIENT_READY = "client_ready"

    ROUND_STARTED = "round_started"
    CLIENT_TRAINING = "client_training"
    CLIENT_SUBMITTED = "client_submitted"

    AGGREGATION_STARTED = "aggregation_started"
    ROUND_COMPLETED = "round_completed"
    ROUND_FAILED = "round_failed"

    EXPERIMENT_COMPLETED = "experiment_completed"
    EXPERIMENT_FAILED = "experiment_failed"


class ExperimentEvent(BaseModel):
    """One ordered event belonging to an experiment."""

    sequence: int = Field(ge=1)
    experiment_id: UUID
    type: ExperimentEventType
    data: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
    )
