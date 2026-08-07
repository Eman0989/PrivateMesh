"""API tests for federated client registration."""

from collections.abc import Iterator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from privatemesh_api.clients.dependencies import client_repository
from privatemesh_api.experiments.dependencies import experiment_repository
from privatemesh_api.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_repositories() -> Iterator[None]:
    """Keep client API tests isolated."""

    client_repository.clear()
    experiment_repository.clear()
    yield
    client_repository.clear()
    experiment_repository.clear()


def create_experiment(
    minimum_clients: int = 2,
    start: bool = True,
) -> dict[str, object]:
    """Create an experiment and optionally open registration."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Fraud Detection Federation",
            "minimum_clients": minimum_clients,
        },
    )

    assert response.status_code == 201
    experiment = response.json()

    if start:
        start_response = client.post(f"/api/v1/experiments/{experiment['id']}/start")
        assert start_response.status_code == 200

    return experiment


def register_client(
    experiment_id: str,
    client_key: str = "northstar-browser-01",
    display_name: str = "Northstar Client",
) -> dict[str, object]:
    """Register a client through the public API."""

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/clients",
        json={
            "client_key": client_key,
            "display_name": display_name,
            "organization": "Northstar Bank",
            "device_type": "browser",
            "dataset_size": 25000,
            "feature_count": 12,
        },
    )

    assert response.status_code == 201
    return response.json()


def test_register_client_returns_connected_client() -> None:
    """A new client should begin in connected status."""

    experiment = create_experiment()
    registered = register_client(str(experiment["id"]))

    assert registered["experiment_id"] == experiment["id"]
    assert registered["status"] == "connected"
    assert registered["dataset_size"] == 25000
    assert registered["ready_at"] is None


def test_list_clients_returns_registered_clients() -> None:
    """The collection endpoint should return experiment clients."""

    experiment = create_experiment()
    experiment_id = str(experiment["id"])

    register_client(
        experiment_id,
        client_key="northstar-01",
        display_name="Northstar Client",
    )
    register_client(
        experiment_id,
        client_key="atlas-01",
        display_name="Atlas Client",
    )

    response = client.get(f"/api/v1/experiments/{experiment_id}/clients")

    assert response.status_code == 200
    assert len(response.json()) == 2


def test_duplicate_client_key_returns_conflict() -> None:
    """A client key must be unique within an experiment."""

    experiment = create_experiment()
    experiment_id = str(experiment["id"])

    register_client(experiment_id)

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/clients",
        json={
            "client_key": "northstar-browser-01",
            "display_name": "Duplicate Client",
            "organization": "Northstar Bank",
            "dataset_size": 1000,
        },
    )

    assert response.status_code == 409
    assert "already registered" in response.json()["detail"]


def test_registration_is_closed_for_draft_experiment() -> None:
    """Clients should not join an experiment that has not started."""

    experiment = create_experiment(start=False)

    response = client.post(
        f"/api/v1/experiments/{experiment['id']}/clients",
        json={
            "client_key": "northstar-browser-01",
            "display_name": "Northstar Client",
            "organization": "Northstar Bank",
            "dataset_size": 25000,
        },
    )

    assert response.status_code == 409
    assert "waiting for clients" in response.json()["detail"]


def test_mark_client_ready_updates_status() -> None:
    """A connected client should be able to become ready."""

    experiment = create_experiment()
    registered = register_client(str(experiment["id"]))

    response = client.post(
        f"/api/v1/experiments/{experiment['id']}/clients/{registered['id']}/ready"
    )

    assert response.status_code == 200
    assert response.json()["status"] == "ready"
    assert response.json()["ready_at"] is not None


def test_marking_client_ready_twice_returns_conflict() -> None:
    """A ready client should not repeat the ready transition."""

    experiment = create_experiment()
    registered = register_client(str(experiment["id"]))
    path = f"/api/v1/experiments/{experiment['id']}/clients/{registered['id']}/ready"

    first_response = client.post(path)
    second_response = client.post(path)

    assert first_response.status_code == 200
    assert second_response.status_code == 409
    assert "Only connected clients" in second_response.json()["detail"]


def test_readiness_reports_minimum_threshold() -> None:
    """Readiness should become true after enough clients are ready."""

    experiment = create_experiment(minimum_clients=2)
    experiment_id = str(experiment["id"])

    first = register_client(
        experiment_id,
        client_key="northstar-01",
        display_name="Northstar Client",
    )
    second = register_client(
        experiment_id,
        client_key="atlas-01",
        display_name="Atlas Client",
    )

    client.post(f"/api/v1/experiments/{experiment_id}/clients/{first['id']}/ready")

    before = client.get(f"/api/v1/experiments/{experiment_id}/clients/readiness")

    client.post(f"/api/v1/experiments/{experiment_id}/clients/{second['id']}/ready")

    after = client.get(f"/api/v1/experiments/{experiment_id}/clients/readiness")

    assert before.status_code == 200
    assert before.json()["ready_clients"] == 1
    assert before.json()["minimum_reached"] is False

    assert after.status_code == 200
    assert after.json()["ready_clients"] == 2
    assert after.json()["minimum_reached"] is True


def test_get_unknown_client_returns_not_found() -> None:
    """An unknown client identifier should return HTTP 404."""

    experiment = create_experiment()

    response = client.get(f"/api/v1/experiments/{experiment['id']}/clients/{uuid4()}")

    assert response.status_code == 404
    assert "was not found" in response.json()["detail"]


def test_register_with_unknown_experiment_returns_not_found() -> None:
    """Registration against an unknown experiment should fail."""

    response = client.post(
        f"/api/v1/experiments/{uuid4()}/clients",
        json={
            "client_key": "northstar-browser-01",
            "display_name": "Northstar Client",
            "organization": "Northstar Bank",
            "dataset_size": 25000,
        },
    )

    assert response.status_code == 404
    assert "was not found" in response.json()["detail"]


def test_invalid_client_configuration_is_rejected() -> None:
    """Invalid client metadata should return HTTP 422."""

    experiment = create_experiment()

    response = client.post(
        f"/api/v1/experiments/{experiment['id']}/clients",
        json={
            "client_key": "x",
            "display_name": "",
            "organization": "A",
            "dataset_size": 0,
        },
    )

    assert response.status_code == 422
