"""API tests for federated experiments."""

from collections.abc import Iterator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from privatemesh_api.experiments.dependencies import experiment_repository
from privatemesh_api.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_experiment_repository() -> Iterator[None]:
    """Keep every API test isolated from previous experiments."""

    experiment_repository.clear()
    yield
    experiment_repository.clear()


def create_experiment(
    name: str = "Fraud Detection Federation",
) -> dict[str, object]:
    """Create an experiment through the public API."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": name,
            "description": "Collaborative fraud model training.",
            "rounds": 15,
            "minimum_clients": 4,
            "local_epochs": 2,
            "learning_rate": 0.05,
            "aggregation_strategy": "fedavg",
        },
    )

    assert response.status_code == 201
    return response.json()


def test_create_experiment_returns_draft() -> None:
    """A newly created experiment should begin in draft status."""

    experiment = create_experiment()

    assert experiment["name"] == "Fraud Detection Federation"
    assert experiment["status"] == "draft"
    assert experiment["rounds"] == 15
    assert experiment["minimum_clients"] == 4
    assert experiment["model_type"] == "logistic_regression"
    assert experiment["dataset_type"] == "synthetic_fraud"
    assert experiment["started_at"] is None


def test_list_experiments_returns_created_records() -> None:
    """The collection endpoint should return stored experiments."""

    create_experiment("Northstar Federation")
    create_experiment("Atlas Federation")

    response = client.get("/api/v1/experiments")

    assert response.status_code == 200

    experiments = response.json()

    assert len(experiments) == 2
    assert {experiment["name"] for experiment in experiments} == {
        "Northstar Federation",
        "Atlas Federation",
    }


def test_get_experiment_returns_matching_record() -> None:
    """An experiment should be retrievable by its identifier."""

    created = create_experiment()

    response = client.get(f"/api/v1/experiments/{created['id']}")

    assert response.status_code == 200
    assert response.json()["id"] == created["id"]


def test_get_unknown_experiment_returns_not_found() -> None:
    """An unknown experiment identifier should return HTTP 404."""

    response = client.get(f"/api/v1/experiments/{uuid4()}")

    assert response.status_code == 404
    assert "was not found" in response.json()["detail"]


def test_start_experiment_waits_for_clients() -> None:
    """Starting a draft should open it for client registration."""

    created = create_experiment()

    response = client.post(f"/api/v1/experiments/{created['id']}/start")

    assert response.status_code == 200
    assert response.json()["status"] == "waiting_for_clients"


def test_starting_experiment_twice_returns_conflict() -> None:
    """A non-draft experiment should not be started again."""

    created = create_experiment()
    path = f"/api/v1/experiments/{created['id']}/start"

    first_response = client.post(path)
    second_response = client.post(path)

    assert first_response.status_code == 200
    assert second_response.status_code == 409
    assert "Only draft experiments" in second_response.json()["detail"]


def test_invalid_experiment_configuration_is_rejected() -> None:
    """Invalid experiment constraints should return HTTP 422."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Invalid Federation",
            "minimum_clients": 1,
            "rounds": 0,
            "learning_rate": 2,
        },
    )

    assert response.status_code == 422


def test_trimmed_mean_requires_at_least_three_clients() -> None:
    """Trimmed mean experiments require enough clients to trim both tails."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Invalid Trimmed Federation",
            "minimum_clients": 2,
            "aggregation_strategy": "trimmed_mean",
        },
    )

    assert response.status_code == 422
    assert "at least 3 clients" in response.text
