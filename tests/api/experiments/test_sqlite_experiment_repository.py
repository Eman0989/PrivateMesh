"""Tests for persistent SQLite experiment storage."""

from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from privatemesh_api.experiments.models import (
    Experiment,
    ExperimentCreate,
    ExperimentStatus,
)
from privatemesh_api.experiments.sqlite_repository import (
    SQLiteExperimentRepository,
)
from privatemesh_api.storage.sqlite import SQLiteDatabase


def make_repository(
    path: Path,
) -> SQLiteExperimentRepository:
    """Create one repository backed by the requested database file."""

    return SQLiteExperimentRepository(
        SQLiteDatabase(path),
    )


def make_experiment(
    *,
    name: str = "Persistent federation",
    created_at: datetime | None = None,
) -> Experiment:
    """Build a valid stored experiment for repository tests."""

    experiment = Experiment.from_create(
        ExperimentCreate(
            name=name,
        )
    )

    if created_at is None:
        return experiment

    return experiment.model_copy(
        update={
            "created_at": created_at,
        }
    )


def test_create_and_get_round_trip(
    tmp_path: Path,
) -> None:
    """Stored experiments should round-trip through SQLite."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment = make_experiment()

    repository.create(experiment)

    assert (
        repository.get(
            experiment.id,
        )
        == experiment
    )


def test_duplicate_create_is_rejected(
    tmp_path: Path,
) -> None:
    """Creating the same experiment twice should preserve repository semantics."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment = make_experiment()

    repository.create(experiment)

    with pytest.raises(
        ValueError,
        match="already exists",
    ):
        repository.create(experiment)


def test_list_all_orders_newest_first(
    tmp_path: Path,
) -> None:
    """Persistent listing order should match the in-memory repository."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )

    older_time = datetime(
        2026,
        8,
        10,
        12,
        0,
        tzinfo=UTC,
    )
    newer_time = older_time + timedelta(
        hours=1,
    )

    older = make_experiment(
        name="Older federation",
        created_at=older_time,
    )
    newer = make_experiment(
        name="Newer federation",
        created_at=newer_time,
    )

    repository.create(older)
    repository.create(newer)

    assert repository.list_all() == [
        newer,
        older,
    ]


def test_save_replaces_existing_experiment(
    tmp_path: Path,
) -> None:
    """Saving an updated model should replace its stored payload."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment = make_experiment()

    repository.create(experiment)

    updated = experiment.model_copy(
        update={
            "status": ExperimentStatus.RUNNING,
        }
    )

    repository.save(updated)

    assert (
        repository.get(
            experiment.id,
        )
        == updated
    )


def test_save_inserts_missing_experiment(
    tmp_path: Path,
) -> None:
    """Save should preserve the current insert-or-replace contract."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment = make_experiment()

    repository.save(experiment)

    assert (
        repository.get(
            experiment.id,
        )
        == experiment
    )


def test_experiment_survives_repository_recreation(
    tmp_path: Path,
) -> None:
    """A new repository instance should recover previously stored state."""

    database_path = tmp_path / "privatemesh.db"

    first_repository = make_repository(
        database_path,
    )
    experiment = make_experiment()

    first_repository.create(
        experiment,
    )

    second_repository = make_repository(
        database_path,
    )

    assert (
        second_repository.get(
            experiment.id,
        )
        == experiment
    )


def test_clear_removes_persistent_experiments(
    tmp_path: Path,
) -> None:
    """The concrete repository should retain the existing test reset helper."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment = make_experiment()

    repository.create(
        experiment,
    )
    repository.clear()

    assert (
        repository.get(
            experiment.id,
        )
        is None
    )
    assert repository.list_all() == []
