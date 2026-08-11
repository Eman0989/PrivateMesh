"""API tests for terminal experiment failure recovery."""

from collections.abc import Iterator
import sqlite3
from unittest.mock import Mock
from uuid import UUID

import pytest
from fastapi.testclient import TestClient

from privatemesh_api.clients.dependencies import client_repository
from privatemesh_api.events.dependencies import (
    event_repository,
    event_service,
)
from privatemesh_api.coordination.events import (
    RuntimeEventCoordinator,
)
from privatemesh_api.experiments.dependencies import (
    experiment_failure_recovery_service,
    experiment_repository,
)
from privatemesh_api.experiments.recovery import (
    ExperimentFailureRecoveryService,
)
from privatemesh_api.storage.runtime import database
from privatemesh_api.main import app
from privatemesh_api.rounds.dependencies import round_repository


client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_repositories() -> Iterator[None]:
    """Keep failure-recovery tests isolated."""

    round_repository.clear()
    client_repository.clear()
    event_repository.clear()
    experiment_repository.clear()

    yield

    round_repository.clear()
    client_repository.clear()
    event_repository.clear()
    experiment_repository.clear()


def test_fail_running_experiment_fails_active_round() -> None:
    """Failing a run should terminally fail its active round as well."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Failure recovery federation",
            "rounds": 2,
            "minimum_clients": 2,
            "aggregation_strategy": "fedavg",
        },
    )
    assert response.status_code == 201

    experiment_id = response.json()["id"]

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/start",
    )
    assert response.status_code == 200

    for key in ("northstar-recovery", "atlas-recovery"):
        response = client.post(
            f"/api/v1/experiments/{experiment_id}/clients",
            json={
                "client_key": key,
                "display_name": key,
                "organization": key,
                "dataset_size": 256,
                "feature_count": 12,
            },
        )
        assert response.status_code == 201

        registered = response.json()

        response = client.post(
            f"/api/v1/experiments/{experiment_id}"
            f"/clients/{registered['id']}/ready",
        )
        assert response.status_code == 200

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/rounds",
    )
    assert response.status_code == 201

    round_id = response.json()["id"]

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/fail",
    )
    assert response.status_code == 200

    failed_experiment = response.json()

    assert failed_experiment["status"] == "failed"
    assert failed_experiment["completed_at"] is not None

    response = client.get(
        f"/api/v1/experiments/{experiment_id}/rounds/{round_id}",
    )
    assert response.status_code == 200

    failed_round = response.json()

    assert failed_round["status"] == "failed"
    assert failed_round["completed_at"] is not None

    events = event_service.list_events(
        UUID(experiment_id),
    )

    assert events[-2].type.value == "round_failed"
    assert events[-2].data["round_id"] == round_id
    assert events[-1].type.value == "experiment_failed"


def test_failure_preserves_completed_round_and_aggregate() -> None:
    """Recovery must preserve durable work from earlier completed rounds."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Partial progress recovery",
            "rounds": 2,
            "minimum_clients": 2,
            "aggregation_strategy": "fedavg",
        },
    )
    assert response.status_code == 201

    experiment_id = response.json()["id"]

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/start",
    )
    assert response.status_code == 200

    registered_clients = []

    for key in ("northstar-partial", "atlas-partial"):
        response = client.post(
            f"/api/v1/experiments/{experiment_id}/clients",
            json={
                "client_key": key,
                "display_name": key,
                "organization": key,
                "dataset_size": 256,
                "feature_count": 3,
            },
        )
        assert response.status_code == 201

        registered = response.json()
        registered_clients.append(registered)

        response = client.post(
            f"/api/v1/experiments/{experiment_id}"
            f"/clients/{registered['id']}/ready",
        )
        assert response.status_code == 200

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/rounds",
    )
    assert response.status_code == 201

    first_round_id = response.json()["id"]

    for index, registered in enumerate(registered_clients):
        response = client.post(
            f"/api/v1/experiments/{experiment_id}"
            f"/rounds/{first_round_id}"
            f"/clients/{registered['id']}/updates",
            json={
                "sample_count": 256,
                "weights": [
                    0.1 + index,
                    0.2 + index,
                    0.3 + index,
                ],
                "bias": 0.05,
                "training_loss": 0.4,
                "training_accuracy": 0.8,
            },
        )
        assert response.status_code == 201

    response = client.post(
        f"/api/v1/experiments/{experiment_id}"
        f"/rounds/{first_round_id}/aggregate",
    )
    assert response.status_code == 200

    first_aggregate = response.json()

    response = client.get(
        f"/api/v1/experiments/{experiment_id}"
        f"/rounds/{first_round_id}",
    )
    assert response.status_code == 200

    first_round_before_failure = response.json()

    assert first_round_before_failure["status"] == "completed"
    assert first_round_before_failure["completed_at"] is not None

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/rounds",
    )
    assert response.status_code == 201

    second_round = response.json()

    assert second_round["round_number"] == 2
    assert second_round["status"] == "collecting_updates"

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/fail",
    )
    assert response.status_code == 200
    assert response.json()["status"] == "failed"

    response = client.get(
        f"/api/v1/experiments/{experiment_id}"
        f"/rounds/{first_round_id}",
    )
    assert response.status_code == 200

    first_round_after_failure = response.json()

    assert first_round_after_failure["status"] == "completed"
    assert (
        first_round_after_failure["completed_at"]
        == first_round_before_failure["completed_at"]
    )

    response = client.get(
        f"/api/v1/experiments/{experiment_id}"
        f"/rounds/{first_round_id}/aggregate",
    )
    assert response.status_code == 200
    assert response.json() == first_aggregate

    response = client.get(
        f"/api/v1/experiments/{experiment_id}"
        f"/rounds/{second_round['id']}",
    )
    assert response.status_code == 200

    failed_second_round = response.json()

    assert failed_second_round["status"] == "failed"
    assert failed_second_round["completed_at"] is not None

    events = event_service.list_events(
        UUID(experiment_id),
    )

    assert events[-2].type.value == "round_failed"
    assert events[-2].data["round_id"] == second_round["id"]
    assert events[-1].type.value == "experiment_failed"


def test_repeated_failure_is_idempotent() -> None:
    """Repeating terminal recovery must not duplicate failure events."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Idempotent failure recovery",
            "rounds": 2,
            "minimum_clients": 2,
            "aggregation_strategy": "fedavg",
        },
    )
    assert response.status_code == 201

    experiment_id = response.json()["id"]

    first_response = client.post(
        f"/api/v1/experiments/{experiment_id}/fail",
    )
    second_response = client.post(
        f"/api/v1/experiments/{experiment_id}/fail",
    )

    assert first_response.status_code == 200
    assert second_response.status_code == 200

    assert first_response.json()["status"] == "failed"
    assert second_response.json()["status"] == "failed"

    assert (
        second_response.json()["completed_at"]
        == first_response.json()["completed_at"]
    )

    events = event_service.list_events(
        UUID(experiment_id),
    )

    failure_events = [
        event
        for event in events
        if event.type.value == "experiment_failed"
    ]

    assert len(failure_events) == 1


def test_completed_experiment_cannot_be_failed() -> None:
    """A successfully completed experiment must remain completed."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Completed federation",
            "rounds": 1,
            "minimum_clients": 2,
            "aggregation_strategy": "fedavg",
        },
    )
    assert response.status_code == 201

    experiment_id = response.json()["id"]

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/start",
    )
    assert response.status_code == 200

    registered_clients = []

    for key in ("northstar-complete", "atlas-complete"):
        response = client.post(
            f"/api/v1/experiments/{experiment_id}/clients",
            json={
                "client_key": key,
                "display_name": key,
                "organization": key,
                "dataset_size": 256,
                "feature_count": 3,
            },
        )
        assert response.status_code == 201

        registered = response.json()
        registered_clients.append(registered)

        response = client.post(
            f"/api/v1/experiments/{experiment_id}"
            f"/clients/{registered['id']}/ready",
        )
        assert response.status_code == 200

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/rounds",
    )
    assert response.status_code == 201

    round_id = response.json()["id"]

    for index, registered in enumerate(registered_clients):
        response = client.post(
            f"/api/v1/experiments/{experiment_id}"
            f"/rounds/{round_id}"
            f"/clients/{registered['id']}/updates",
            json={
                "sample_count": 256,
                "weights": [
                    0.1 + index,
                    0.2 + index,
                    0.3 + index,
                ],
                "bias": 0.05,
                "training_loss": 0.4,
                "training_accuracy": 0.8,
            },
        )
        assert response.status_code == 201

    response = client.post(
        f"/api/v1/experiments/{experiment_id}"
        f"/rounds/{round_id}/aggregate",
    )
    assert response.status_code == 200

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/fail",
    )

    assert response.status_code == 409
    assert (
        response.json()["detail"]
        == "Completed experiments cannot be failed."
    )

    response = client.get(
        f"/api/v1/experiments/{experiment_id}",
    )

    assert response.status_code == 200
    assert response.json()["status"] == "completed"


def test_failure_recovery_rolls_back_atomically() -> None:
    """State changes must roll back if terminal event persistence fails."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Atomic rollback recovery",
            "rounds": 2,
            "minimum_clients": 2,
            "aggregation_strategy": "fedavg",
        },
    )
    assert response.status_code == 201

    experiment_id = response.json()["id"]

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/start",
    )
    assert response.status_code == 200

    for key in ("northstar-atomic", "atlas-atomic"):
        response = client.post(
            f"/api/v1/experiments/{experiment_id}/clients",
            json={
                "client_key": key,
                "display_name": key,
                "organization": key,
                "dataset_size": 256,
                "feature_count": 12,
            },
        )
        assert response.status_code == 201

        registered = response.json()

        response = client.post(
            f"/api/v1/experiments/{experiment_id}"
            f"/clients/{registered['id']}/ready",
        )
        assert response.status_code == 200

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/rounds",
    )
    assert response.status_code == 201

    round_id = response.json()["id"]

    with database.connect() as connection:
        connection.execute(
            """
            CREATE TRIGGER fail_recovery_event_insert
            BEFORE INSERT ON events
            WHEN NEW.payload_json LIKE '%experiment_failed%'
            BEGIN
                SELECT RAISE(
                    ABORT,
                    'forced recovery event failure'
                );
            END
            """
        )

    try:
        with pytest.raises(
            sqlite3.IntegrityError,
            match="forced recovery event failure",
        ):
            experiment_failure_recovery_service.fail(
                UUID(experiment_id),
            )
    finally:
        with database.connect() as connection:
            connection.execute(
                "DROP TRIGGER IF EXISTS fail_recovery_event_insert"
            )

    response = client.get(
        f"/api/v1/experiments/{experiment_id}",
    )

    assert response.status_code == 200
    assert response.json()["status"] == "running"
    assert response.json()["completed_at"] is None

    response = client.get(
        f"/api/v1/experiments/{experiment_id}/rounds/{round_id}",
    )

    assert response.status_code == 200
    assert response.json()["status"] == "collecting_updates"
    assert response.json()["completed_at"] is None

    events = event_service.list_events(
        UUID(experiment_id),
    )

    assert all(
        event.type.value not in {
            "round_failed",
            "experiment_failed",
        }
        for event in events
    )


def test_notification_failure_does_not_undo_durable_recovery() -> None:
    """Ephemeral wake-up failure must not invalidate committed recovery."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Notification failure recovery",
            "rounds": 2,
            "minimum_clients": 2,
            "aggregation_strategy": "fedavg",
        },
    )
    assert response.status_code == 201

    experiment_id = response.json()["id"]

    coordinator = Mock(
        spec=RuntimeEventCoordinator,
    )
    coordinator.notify.side_effect = RuntimeError(
        "runtime notification failed"
    )

    service = ExperimentFailureRecoveryService(
        database,
        coordinator,
    )

    failed_experiment = service.fail(
        UUID(experiment_id),
    )

    assert failed_experiment.status.value == "failed"

    coordinator.notify.assert_called_once()

    response = client.get(
        f"/api/v1/experiments/{experiment_id}",
    )

    assert response.status_code == 200
    assert response.json()["status"] == "failed"
    assert response.json()["completed_at"] is not None

    events = event_service.list_events(
        UUID(experiment_id),
    )

    failure_events = [
        event
        for event in events
        if event.type.value == "experiment_failed"
    ]

    assert len(failure_events) == 1
