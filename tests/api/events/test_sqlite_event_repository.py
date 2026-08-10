"""Tests for persistent SQLite lifecycle event storage."""

from pathlib import Path
from uuid import uuid4

from privatemesh_api.events.models import (
    ExperimentEventType,
)
from privatemesh_api.events.sqlite_repository import (
    SQLiteEventRepository,
)
from privatemesh_api.storage.sqlite import SQLiteDatabase


def make_repository(
    path: Path,
) -> SQLiteEventRepository:
    """Create one event repository backed by the requested database."""

    return SQLiteEventRepository(
        SQLiteDatabase(path),
    )


def test_first_event_receives_sequence_one(
    tmp_path: Path,
) -> None:
    """A new experiment stream should begin at sequence one."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()

    event = repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
    )

    assert event.sequence == 1
    assert event.experiment_id == experiment_id


def test_sequences_increase_for_one_experiment(
    tmp_path: Path,
) -> None:
    """Events in one stream should receive increasing sequences."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()

    first = repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
    )
    second = repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_STARTED,
    )

    assert first.sequence == 1
    assert second.sequence == 2


def test_sequences_are_independent_per_experiment(
    tmp_path: Path,
) -> None:
    """Each experiment should own an independent event sequence."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )

    first_experiment = uuid4()
    second_experiment = uuid4()

    first = repository.append(
        first_experiment,
        ExperimentEventType.EXPERIMENT_CREATED,
    )
    second = repository.append(
        second_experiment,
        ExperimentEventType.EXPERIMENT_CREATED,
    )

    assert first.sequence == 1
    assert second.sequence == 1


def test_list_events_preserves_order_and_payload(
    tmp_path: Path,
) -> None:
    """Stored lifecycle events should round-trip in sequence order."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()

    first = repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
        {
            "name": "Persistent federation",
        },
    )
    second = repository.append(
        experiment_id,
        ExperimentEventType.CLIENT_REGISTERED,
        {
            "client_id": str(uuid4()),
            "dataset_size": 5000,
        },
    )

    assert repository.list_for_experiment(
        experiment_id,
    ) == [
        first,
        second,
    ]


def test_list_events_resumes_after_sequence(
    tmp_path: Path,
) -> None:
    """Resume queries should return only later lifecycle events."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()

    repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
    )
    second = repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_STARTED,
    )
    third = repository.append(
        experiment_id,
        ExperimentEventType.ROUND_STARTED,
    )

    assert repository.list_for_experiment(
        experiment_id,
        after_sequence=1,
    ) == [
        second,
        third,
    ]

    assert (
        repository.list_for_experiment(
            experiment_id,
            after_sequence=3,
        )
        == []
    )


def test_returned_events_do_not_mutate_stored_payload(
    tmp_path: Path,
) -> None:
    """Reading events should preserve in-memory deep-copy semantics."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()

    repository.append(
        experiment_id,
        ExperimentEventType.CLIENT_REGISTERED,
        {
            "metadata": {
                "organization": "Northstar Bank",
            },
        },
    )

    first_read = repository.list_for_experiment(
        experiment_id,
    )

    first_read[0].data["metadata"]["organization"] = "Changed locally"

    second_read = repository.list_for_experiment(
        experiment_id,
    )

    assert second_read[0].data == {
        "metadata": {
            "organization": "Northstar Bank",
        },
    }


def test_sequence_continues_after_repository_recreation(
    tmp_path: Path,
) -> None:
    """A recreated repository should continue the persisted sequence."""

    database_path = tmp_path / "privatemesh.db"
    experiment_id = uuid4()

    first_repository = make_repository(
        database_path,
    )

    first_repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
    )
    second = first_repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_STARTED,
    )

    second_repository = make_repository(
        database_path,
    )

    third = second_repository.append(
        experiment_id,
        ExperimentEventType.ROUND_STARTED,
    )

    assert second.sequence == 2
    assert third.sequence == 3

    assert [
        event.sequence
        for event in second_repository.list_for_experiment(
            experiment_id,
        )
    ] == [
        1,
        2,
        3,
    ]


def test_clear_removes_persistent_event_streams(
    tmp_path: Path,
) -> None:
    """The SQLite repository should retain the existing reset helper."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()

    repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
    )

    repository.clear()

    assert (
        repository.list_for_experiment(
            experiment_id,
        )
        == []
    )

    restarted = repository.append(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
    )

    assert restarted.sequence == 1
