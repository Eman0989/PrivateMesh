"""Tests for persistent SQLite training-round storage."""

from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from privatemesh_api.rounds.errors import (
    DuplicateAggregationError,
    DuplicateRoundError,
    DuplicateUpdateError,
)
from privatemesh_api.rounds.models import (
    AggregatedModel,
    LocalModelUpdate,
    LocalModelUpdateCreate,
    RoundStatus,
    TrainingRound,
)
from privatemesh_api.rounds.sqlite_repository import (
    SQLiteRoundRepository,
)
from privatemesh_api.storage.sqlite import SQLiteDatabase


def make_repository(
    path: Path,
) -> SQLiteRoundRepository:
    """Create one round repository backed by the requested database."""

    return SQLiteRoundRepository(
        SQLiteDatabase(path),
    )


def make_round(
    *,
    experiment_id: UUID | None = None,
    round_number: int = 1,
    participant_client_ids: list[UUID] | None = None,
) -> TrainingRound:
    """Build a valid training round for repository tests."""

    return TrainingRound.create(
        experiment_id or uuid4(),
        round_number,
        participant_client_ids
        or [
            uuid4(),
            uuid4(),
        ],
        model_dimension=3,
    )


def make_update(
    *,
    experiment_id: UUID,
    round_id: UUID,
    client_id: UUID,
    submitted_at: datetime | None = None,
) -> LocalModelUpdate:
    """Build a valid local model update."""

    update = LocalModelUpdate.from_create(
        experiment_id,
        round_id,
        client_id,
        LocalModelUpdateCreate(
            sample_count=1000,
            weights=[
                0.1,
                0.2,
                0.3,
            ],
            bias=0.05,
            training_loss=0.4,
            training_accuracy=0.8,
        ),
    )

    if submitted_at is None:
        return update

    return update.model_copy(
        update={
            "submitted_at": submitted_at,
        }
    )


def make_aggregate(
    *,
    experiment_id: UUID,
    round_id: UUID,
    round_number: int = 1,
) -> AggregatedModel:
    """Build a valid aggregated model."""

    return AggregatedModel(
        experiment_id=experiment_id,
        round_id=round_id,
        round_number=round_number,
        strategy="fedavg",
        total_sample_count=2000,
        contributor_count=2,
        weights=(
            0.15,
            0.25,
            0.35,
        ),
        bias=0.075,
        weighted_training_loss=0.35,
        weighted_training_accuracy=0.85,
    )


def test_create_and_get_round_round_trip(
    tmp_path: Path,
) -> None:
    """Stored rounds should round-trip through SQLite."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    training_round = make_round()

    repository.create_round(
        training_round,
    )

    assert (
        repository.get_round(
            training_round.id,
        )
        == training_round
    )


def test_duplicate_round_number_is_rejected_per_experiment(
    tmp_path: Path,
) -> None:
    """An experiment should contain only one created round number."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()

    first = make_round(
        experiment_id=experiment_id,
        round_number=1,
    )
    duplicate = make_round(
        experiment_id=experiment_id,
        round_number=1,
    )

    repository.create_round(first)

    with pytest.raises(
        DuplicateRoundError,
        match="already contains round 1",
    ):
        repository.create_round(
            duplicate,
        )


def test_same_round_number_is_allowed_for_different_experiments(
    tmp_path: Path,
) -> None:
    """Round-number uniqueness should remain scoped to an experiment."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )

    first = make_round(
        experiment_id=uuid4(),
        round_number=1,
    )
    second = make_round(
        experiment_id=uuid4(),
        round_number=1,
    )

    repository.create_round(first)
    repository.create_round(second)

    assert (
        repository.get_round(
            first.id,
        )
        == first
    )
    assert (
        repository.get_round(
            second.id,
        )
        == second
    )


def test_list_for_experiment_orders_by_round_number(
    tmp_path: Path,
) -> None:
    """Persistent round listing should match the in-memory ordering."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()

    later = make_round(
        experiment_id=experiment_id,
        round_number=2,
    )
    earlier = make_round(
        experiment_id=experiment_id,
        round_number=1,
    )
    other = make_round(
        experiment_id=uuid4(),
        round_number=1,
    )

    repository.create_round(later)
    repository.create_round(other)
    repository.create_round(earlier)

    assert repository.list_for_experiment(
        experiment_id,
    ) == [
        earlier,
        later,
    ]


def test_save_round_replaces_existing_round(
    tmp_path: Path,
) -> None:
    """Saving should replace the stored payload for an existing round ID."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    training_round = make_round()

    repository.create_round(
        training_round,
    )

    updated = training_round.model_copy(
        update={
            "status": RoundStatus.COMPLETED,
            "received_updates": training_round.expected_updates,
        }
    )

    repository.save_round(updated)

    assert (
        repository.get_round(
            training_round.id,
        )
        == updated
    )


def test_save_round_inserts_missing_round(
    tmp_path: Path,
) -> None:
    """Save should preserve the existing insert-or-replace contract."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    training_round = make_round()

    repository.save_round(
        training_round,
    )

    assert (
        repository.get_round(
            training_round.id,
        )
        == training_round
    )


def test_create_and_get_update_round_trip(
    tmp_path: Path,
) -> None:
    """Stored local model updates should round-trip through SQLite."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()
    round_id = uuid4()
    client_id = uuid4()

    update = make_update(
        experiment_id=experiment_id,
        round_id=round_id,
        client_id=client_id,
    )

    repository.create_update(update)

    assert (
        repository.get_update(
            round_id,
            client_id,
        )
        == update
    )


def test_duplicate_client_update_is_rejected_per_round(
    tmp_path: Path,
) -> None:
    """A client should submit only one stored update per round."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()
    round_id = uuid4()
    client_id = uuid4()

    first = make_update(
        experiment_id=experiment_id,
        round_id=round_id,
        client_id=client_id,
    )
    duplicate = make_update(
        experiment_id=experiment_id,
        round_id=round_id,
        client_id=client_id,
    )

    repository.create_update(first)

    with pytest.raises(
        DuplicateUpdateError,
        match="already submitted an update",
    ):
        repository.create_update(
            duplicate,
        )


def test_list_updates_orders_by_submission_time(
    tmp_path: Path,
) -> None:
    """Persistent update listing should match in-memory ordering."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()
    round_id = uuid4()

    earlier_time = datetime(
        2026,
        8,
        10,
        12,
        0,
        tzinfo=UTC,
    )
    later_time = earlier_time + timedelta(
        seconds=30,
    )

    later = make_update(
        experiment_id=experiment_id,
        round_id=round_id,
        client_id=uuid4(),
        submitted_at=later_time,
    )
    earlier = make_update(
        experiment_id=experiment_id,
        round_id=round_id,
        client_id=uuid4(),
        submitted_at=earlier_time,
    )
    other_round = make_update(
        experiment_id=experiment_id,
        round_id=uuid4(),
        client_id=uuid4(),
        submitted_at=earlier_time,
    )

    repository.create_update(later)
    repository.create_update(other_round)
    repository.create_update(earlier)

    assert repository.list_updates(
        round_id,
    ) == [
        earlier,
        later,
    ]


def test_create_and_get_aggregate_round_trip(
    tmp_path: Path,
) -> None:
    """Aggregated global models should round-trip through SQLite."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()
    round_id = uuid4()

    aggregate = make_aggregate(
        experiment_id=experiment_id,
        round_id=round_id,
    )

    repository.create_aggregate(
        aggregate,
    )

    assert (
        repository.get_aggregate(
            round_id,
        )
        == aggregate
    )


def test_duplicate_aggregate_is_rejected_per_round(
    tmp_path: Path,
) -> None:
    """Only one stored aggregate should exist for a round."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()
    round_id = uuid4()

    first = make_aggregate(
        experiment_id=experiment_id,
        round_id=round_id,
    )
    duplicate = make_aggregate(
        experiment_id=experiment_id,
        round_id=round_id,
    )

    repository.create_aggregate(first)

    with pytest.raises(
        DuplicateAggregationError,
        match="already been aggregated",
    ):
        repository.create_aggregate(
            duplicate,
        )


def test_round_state_survives_repository_recreation(
    tmp_path: Path,
) -> None:
    """Round, update, and aggregate state should survive recreation."""

    database_path = tmp_path / "privatemesh.db"
    first_repository = make_repository(
        database_path,
    )

    experiment_id = uuid4()
    client_id = uuid4()
    training_round = make_round(
        experiment_id=experiment_id,
        participant_client_ids=[
            client_id,
            uuid4(),
        ],
    )
    update = make_update(
        experiment_id=experiment_id,
        round_id=training_round.id,
        client_id=client_id,
    )
    aggregate = make_aggregate(
        experiment_id=experiment_id,
        round_id=training_round.id,
    )

    first_repository.create_round(
        training_round,
    )
    first_repository.create_update(
        update,
    )
    first_repository.create_aggregate(
        aggregate,
    )

    second_repository = make_repository(
        database_path,
    )

    assert (
        second_repository.get_round(
            training_round.id,
        )
        == training_round
    )

    assert (
        second_repository.get_update(
            training_round.id,
            client_id,
        )
        == update
    )

    assert (
        second_repository.get_aggregate(
            training_round.id,
        )
        == aggregate
    )


def test_clear_removes_all_persistent_round_state(
    tmp_path: Path,
) -> None:
    """Clear should remove rounds, updates, and aggregates together."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )

    experiment_id = uuid4()
    client_id = uuid4()
    training_round = make_round(
        experiment_id=experiment_id,
    )
    update = make_update(
        experiment_id=experiment_id,
        round_id=training_round.id,
        client_id=client_id,
    )
    aggregate = make_aggregate(
        experiment_id=experiment_id,
        round_id=training_round.id,
    )

    repository.create_round(training_round)
    repository.create_update(update)
    repository.create_aggregate(aggregate)

    repository.clear()

    assert (
        repository.get_round(
            training_round.id,
        )
        is None
    )

    assert (
        repository.get_update(
            training_round.id,
            client_id,
        )
        is None
    )

    assert (
        repository.get_aggregate(
            training_round.id,
        )
        is None
    )

    assert (
        repository.list_for_experiment(
            experiment_id,
        )
        == []
    )

    assert (
        repository.list_updates(
            training_round.id,
        )
        == []
    )
