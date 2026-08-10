"""Tests for persistent SQLite federated-client storage."""

from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from privatemesh_api.clients.models import (
    ClientRegister,
    ClientStatus,
    FederatedClient,
)
from privatemesh_api.clients.sqlite_repository import (
    SQLiteClientRepository,
)
from privatemesh_api.storage.sqlite import SQLiteDatabase


def make_repository(
    path: Path,
) -> SQLiteClientRepository:
    """Create one client repository backed by the requested database."""

    return SQLiteClientRepository(
        SQLiteDatabase(path),
    )


def make_client(
    *,
    experiment_id: UUID | None = None,
    client_key: str = "northstar-browser",
    connected_at: datetime | None = None,
) -> FederatedClient:
    """Build a valid federated client for repository tests."""

    client = FederatedClient.from_register(
        experiment_id or uuid4(),
        ClientRegister(
            client_key=client_key,
            display_name="Northstar Browser",
            organization="Northstar Bank",
            dataset_size=5000,
        ),
    )

    if connected_at is None:
        return client

    return client.model_copy(
        update={
            "connected_at": connected_at,
            "last_seen_at": connected_at,
        }
    )


def test_create_and_get_round_trip(
    tmp_path: Path,
) -> None:
    """Stored clients should round-trip through SQLite."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    client = make_client()

    repository.create(client)

    assert (
        repository.get(
            client.id,
        )
        == client
    )


def test_duplicate_client_id_is_rejected(
    tmp_path: Path,
) -> None:
    """Creating the same client twice should preserve repository semantics."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    client = make_client()

    repository.create(client)

    with pytest.raises(
        ValueError,
        match="already exists",
    ):
        repository.create(client)


def test_find_by_key_is_scoped_to_experiment(
    tmp_path: Path,
) -> None:
    """Client-key lookup should remain isolated to one experiment."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )

    first_experiment = uuid4()
    second_experiment = uuid4()

    first = make_client(
        experiment_id=first_experiment,
        client_key="shared-browser",
    )
    second = make_client(
        experiment_id=second_experiment,
        client_key="shared-browser",
    )

    repository.create(first)
    repository.create(second)

    assert (
        repository.find_by_key(
            first_experiment,
            "shared-browser",
        )
        == first
    )

    assert (
        repository.find_by_key(
            second_experiment,
            "shared-browser",
        )
        == second
    )

    assert (
        repository.find_by_key(
            uuid4(),
            "shared-browser",
        )
        is None
    )


def test_list_for_experiment_orders_by_connection_time(
    tmp_path: Path,
) -> None:
    """Persistent client ordering should match the in-memory repository."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    experiment_id = uuid4()

    earlier_time = datetime(
        2026,
        8,
        10,
        12,
        0,
        tzinfo=UTC,
    )
    later_time = earlier_time + timedelta(
        minutes=5,
    )

    later = make_client(
        experiment_id=experiment_id,
        client_key="later-browser",
        connected_at=later_time,
    )
    earlier = make_client(
        experiment_id=experiment_id,
        client_key="earlier-browser",
        connected_at=earlier_time,
    )
    other_experiment = make_client(
        experiment_id=uuid4(),
        client_key="other-browser",
        connected_at=earlier_time,
    )

    repository.create(later)
    repository.create(other_experiment)
    repository.create(earlier)

    assert repository.list_for_experiment(
        experiment_id,
    ) == [
        earlier,
        later,
    ]


def test_save_replaces_existing_client(
    tmp_path: Path,
) -> None:
    """Saving an updated client should replace its stored payload."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    client = make_client()

    repository.create(client)

    updated = client.model_copy(
        update={
            "status": ClientStatus.READY,
            "ready_at": datetime(
                2026,
                8,
                10,
                13,
                0,
                tzinfo=UTC,
            ),
        }
    )

    repository.save(updated)

    assert (
        repository.get(
            client.id,
        )
        == updated
    )


def test_save_inserts_missing_client(
    tmp_path: Path,
) -> None:
    """Save should preserve the current insert-or-replace contract."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    client = make_client()

    repository.save(client)

    assert (
        repository.get(
            client.id,
        )
        == client
    )


def test_client_survives_repository_recreation(
    tmp_path: Path,
) -> None:
    """A new repository instance should recover stored client state."""

    database_path = tmp_path / "privatemesh.db"

    first_repository = make_repository(
        database_path,
    )
    client = make_client()

    first_repository.create(client)

    second_repository = make_repository(
        database_path,
    )

    assert (
        second_repository.get(
            client.id,
        )
        == client
    )

    assert (
        second_repository.find_by_key(
            client.experiment_id,
            client.client_key,
        )
        == client
    )


def test_clear_removes_persistent_clients(
    tmp_path: Path,
) -> None:
    """The concrete repository should retain the existing reset helper."""

    repository = make_repository(
        tmp_path / "privatemesh.db",
    )
    client = make_client()

    repository.create(client)
    repository.clear()

    assert (
        repository.get(
            client.id,
        )
        is None
    )

    assert (
        repository.list_for_experiment(
            client.experiment_id,
        )
        == []
    )
