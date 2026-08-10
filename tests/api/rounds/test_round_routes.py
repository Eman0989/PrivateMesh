"""API tests for federated training rounds."""

from collections.abc import Iterator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from privatemesh_api.clients.dependencies import client_repository
from privatemesh_api.experiments.dependencies import experiment_repository
from privatemesh_api.main import app
from privatemesh_api.rounds.dependencies import round_repository

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_repositories() -> Iterator[None]:
    """Keep round API tests isolated."""

    round_repository.clear()
    client_repository.clear()
    experiment_repository.clear()

    yield

    round_repository.clear()
    client_repository.clear()
    experiment_repository.clear()


def create_experiment(
    minimum_clients: int = 2,
    rounds: int = 3,
    aggregation_strategy: str = "fedavg",
    secure_aggregation_enabled: bool = False,
) -> dict[str, object]:
    """Create and open an experiment."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "PrivateMesh Fraud Federation",
            "minimum_clients": minimum_clients,
            "rounds": rounds,
            "aggregation_strategy": aggregation_strategy,
            "secure_aggregation_enabled": secure_aggregation_enabled,
        },
    )

    assert response.status_code == 201
    experiment = response.json()

    response = client.post(f"/api/v1/experiments/{experiment['id']}/start")

    assert response.status_code == 200
    return experiment


def register_ready_client(
    experiment_id: str,
    key: str,
    feature_count: int = 3,
    dataset_size: int = 10000,
) -> dict[str, object]:
    """Register and mark a client ready."""

    response = client.post(
        f"/api/v1/experiments/{experiment_id}/clients",
        json={
            "client_key": key,
            "display_name": f"Client {key}",
            "organization": f"Organization {key}",
            "dataset_size": dataset_size,
            "feature_count": feature_count,
        },
    )

    assert response.status_code == 201
    registered = response.json()

    response = client.post(f"/api/v1/experiments/{experiment_id}/clients/{registered['id']}/ready")

    assert response.status_code == 200
    return response.json()


def create_ready_federation(
    secure_aggregation_enabled: bool = False,
) -> tuple[
    dict[str, object],
    list[dict[str, object]],
]:
    """Create an experiment with two ready participants."""

    experiment = create_experiment(
        secure_aggregation_enabled=secure_aggregation_enabled,
    )

    clients = [
        register_ready_client(
            str(experiment["id"]),
            "northstar-01",
        ),
        register_ready_client(
            str(experiment["id"]),
            "atlas-01",
        ),
    ]

    return experiment, clients


def start_round(
    experiment_id: str,
) -> dict[str, object]:
    """Start a training round through the API."""

    response = client.post(f"/api/v1/experiments/{experiment_id}/rounds")

    assert response.status_code == 201
    return response.json()


def submit_update(
    experiment_id: str,
    round_id: str,
    client_id: str,
    weights: list[float] | None = None,
    sample_count: int = 8000,
    bias: float = 0.05,
):
    """Submit a local model update."""

    return client.post(
        f"/api/v1/experiments/{experiment_id}/rounds/{round_id}/clients/{client_id}/updates",
        json={
            "sample_count": sample_count,
            "weights": weights or [0.1, 0.2, 0.3],
            "bias": bias,
            "training_loss": 0.4,
            "training_accuracy": 0.82,
        },
    )


def test_start_round_selects_ready_clients() -> None:
    """A round should contain all ready participants."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    assert training_round["round_number"] == 1
    assert training_round["status"] == "collecting_updates"
    assert training_round["expected_updates"] == 2
    assert training_round["received_updates"] == 0
    assert training_round["model_dimension"] == 3

    assert set(training_round["participant_client_ids"]) == {
        clients[0]["id"],
        clients[1]["id"],
    }


def test_start_round_moves_experiment_to_running() -> None:
    """Starting the first round should activate the experiment."""

    experiment, _ = create_ready_federation()
    start_round(str(experiment["id"]))

    response = client.get(f"/api/v1/experiments/{experiment['id']}")

    assert response.status_code == 200
    assert response.json()["status"] == "running"
    assert response.json()["started_at"] is not None


def test_start_round_requires_minimum_ready_clients() -> None:
    """Too few ready participants should return HTTP 409."""

    experiment = create_experiment(minimum_clients=2)

    register_ready_client(
        str(experiment["id"]),
        "northstar-01",
    )

    response = client.post(f"/api/v1/experiments/{experiment['id']}/rounds")

    assert response.status_code == 409
    assert "ready clients" in response.json()["detail"]


def test_start_round_rejects_mismatched_dimensions() -> None:
    """Participating clients must agree on model dimensions."""

    experiment = create_experiment()

    register_ready_client(
        str(experiment["id"]),
        "northstar-01",
        feature_count=3,
    )

    register_ready_client(
        str(experiment["id"]),
        "atlas-01",
        feature_count=4,
    )

    response = client.post(f"/api/v1/experiments/{experiment['id']}/rounds")

    assert response.status_code == 422
    assert "feature count" in response.json()["detail"]


def test_list_and_get_round() -> None:
    """Created rounds should be retrievable."""

    experiment, _ = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    list_response = client.get(f"/api/v1/experiments/{experiment['id']}/rounds")

    get_response = client.get(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}"
    )

    assert list_response.status_code == 200
    assert len(list_response.json()) == 1

    assert get_response.status_code == 200
    assert get_response.json()["id"] == training_round["id"]


def test_first_update_keeps_round_collecting() -> None:
    """One submission should not complete a two-client round."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    response = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
    )

    assert response.status_code == 201
    result = response.json()

    assert result["training_round"]["received_updates"] == 1
    assert result["training_round"]["status"] == "collecting_updates"
    assert result["update"]["weights"] == pytest.approx([0.1, 0.2, 0.3])
    assert result["update"]["bias"] == pytest.approx(0.05)


def test_all_updates_make_round_ready_to_aggregate() -> None:
    """The final required update should close collection."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    first = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
    )

    second = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[1]["id"]),
        weights=[0.3, 0.1, 0.4],
    )

    assert first.status_code == 201
    assert second.status_code == 201

    result = second.json()["training_round"]

    assert result["received_updates"] == 2
    assert result["status"] == "ready_to_aggregate"


def test_duplicate_update_is_rejected() -> None:
    """One participant may submit only once per round."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    first = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
    )

    second = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
    )

    assert first.status_code == 201
    assert second.status_code == 409
    assert "already submitted" in second.json()["detail"]


def test_wrong_model_dimension_is_rejected() -> None:
    """Local update dimensions must match the round model."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    response = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
        weights=[0.1, 0.2],
    )

    assert response.status_code == 422
    assert "Expected 3 weights" in response.json()["detail"]


def test_sample_count_cannot_exceed_client_dataset() -> None:
    """Clients cannot report more samples than they own."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    response = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
        sample_count=20000,
    )

    assert response.status_code == 422
    assert "dataset size" in response.json()["detail"]


def test_list_updates_returns_submissions() -> None:
    """The update ledger should expose accepted submissions."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
    )

    response = client.get(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/updates"
    )

    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["client_id"] == clients[0]["id"]
    assert response.json()[0]["weights"] == pytest.approx([0.1, 0.2, 0.3])
    assert response.json()[0]["bias"] == pytest.approx(0.05)


def test_secure_update_submission_hides_model_parameters() -> None:
    """Secure submissions should expose metadata, not model parameters."""

    experiment, clients = create_ready_federation(
        secure_aggregation_enabled=True,
    )
    training_round = start_round(str(experiment["id"]))

    response = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
    )

    assert response.status_code == 201

    update = response.json()["update"]

    assert update["client_id"] == clients[0]["id"]
    assert update["sample_count"] == 8000
    assert update["training_loss"] == pytest.approx(0.4)
    assert update["training_accuracy"] == pytest.approx(0.82)
    assert "weights" not in update
    assert "bias" not in update


def test_secure_update_list_hides_model_parameters() -> None:
    """Secure update listings should expose metadata only."""

    experiment, clients = create_ready_federation(
        secure_aggregation_enabled=True,
    )
    training_round = start_round(str(experiment["id"]))

    submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
    )

    response = client.get(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/updates"
    )

    assert response.status_code == 200
    assert len(response.json()) == 1

    update = response.json()[0]

    assert update["client_id"] == clients[0]["id"]
    assert update["sample_count"] == 8000
    assert "weights" not in update
    assert "bias" not in update


def test_secure_redaction_preserves_internal_fedavg() -> None:
    """Redaction must not remove masked values needed by FedAvg."""

    experiment, clients = create_ready_federation(
        secure_aggregation_enabled=True,
    )
    training_round = start_round(str(experiment["id"]))

    first = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
        weights=[1.1, 2.8, 2.05],
        sample_count=1000,
        bias=0.06,
    )

    second = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[1]["id"]),
        weights=[
            2.9666666666666668,
            1.0666666666666667,
            3.9833333333333334,
        ],
        sample_count=3000,
        bias=0.04666666666666667,
    )

    assert first.status_code == 201
    assert second.status_code == 201

    assert "weights" not in first.json()["update"]
    assert "weights" not in second.json()["update"]

    response = client.post(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/aggregate"
    )

    assert response.status_code == 200

    aggregate = response.json()

    assert aggregate["strategy"] == "fedavg"
    assert aggregate["total_sample_count"] == 4000
    assert aggregate["weights"] == pytest.approx([2.5, 1.5, 3.5])
    assert aggregate["bias"] == pytest.approx(0.05)


def test_unknown_round_returns_not_found() -> None:
    """Unknown round identifiers should return HTTP 404."""

    experiment, _ = create_ready_federation()

    response = client.get(f"/api/v1/experiments/{experiment['id']}/rounds/{uuid4()}")

    assert response.status_code == 404


def finish_round_updates(
    experiment: dict[str, object],
    clients: list[dict[str, object]],
    training_round: dict[str, object],
) -> None:
    """Submit all required updates to a round."""

    first = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
        weights=[1.0, 3.0, 2.0],
        sample_count=1000,
    )

    second = submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[1]["id"]),
        weights=[3.0, 1.0, 4.0],
        sample_count=3000,
    )

    assert first.status_code == 201
    assert second.status_code == 201


def test_aggregate_round_returns_global_model() -> None:
    """A ready round should produce a FedAvg global model."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    finish_round_updates(
        experiment,
        clients,
        training_round,
    )

    response = client.post(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/aggregate"
    )

    assert response.status_code == 200

    aggregate = response.json()

    assert aggregate["strategy"] == "fedavg"
    assert aggregate["contributor_count"] == 2
    assert aggregate["total_sample_count"] == 4000
    assert aggregate["weights"] == pytest.approx([2.5, 1.5, 3.5])
    assert aggregate["bias"] == pytest.approx(0.05)


def test_get_aggregate_returns_stored_global_model() -> None:
    """Aggregated models should remain retrievable."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    finish_round_updates(
        experiment,
        clients,
        training_round,
    )

    create_response = client.post(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/aggregate"
    )

    assert create_response.status_code == 200

    response = client.get(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/aggregate"
    )

    assert response.status_code == 200
    assert response.json()["id"] == create_response.json()["id"]


def test_aggregate_before_all_updates_returns_conflict() -> None:
    """Incomplete rounds must not be aggregated."""

    experiment, clients = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    submit_update(
        str(experiment["id"]),
        str(training_round["id"]),
        str(clients[0]["id"]),
    )

    response = client.post(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/aggregate"
    )

    assert response.status_code == 409
    assert "ready to aggregate" in response.json()["detail"]


def test_get_missing_aggregate_returns_not_found() -> None:
    """A round without a global model should return HTTP 404."""

    experiment, _ = create_ready_federation()
    training_round = start_round(str(experiment["id"]))

    response = client.get(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/aggregate"
    )

    assert response.status_code == 404
    assert "has not been aggregated" in response.json()["detail"]


def test_completed_round_prepares_clients_for_next_round() -> None:
    """After aggregation, participants should become ready again."""

    experiment, clients = create_ready_federation()
    first_round = start_round(str(experiment["id"]))

    finish_round_updates(
        experiment,
        clients,
        first_round,
    )

    response = client.post(
        f"/api/v1/experiments/{experiment['id']}/rounds/{first_round['id']}/aggregate"
    )

    assert response.status_code == 200

    second_round_response = client.post(f"/api/v1/experiments/{experiment['id']}/rounds")

    assert second_round_response.status_code == 201
    assert second_round_response.json()["round_number"] == 2


def test_final_round_completes_experiment() -> None:
    """Aggregating the configured final round should finish training."""

    experiment = create_experiment(
        minimum_clients=2,
        rounds=1,
    )

    clients = [
        register_ready_client(
            str(experiment["id"]),
            "northstar-final",
        ),
        register_ready_client(
            str(experiment["id"]),
            "atlas-final",
        ),
    ]

    training_round = start_round(str(experiment["id"]))

    finish_round_updates(
        experiment,
        clients,
        training_round,
    )

    aggregate_response = client.post(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/aggregate"
    )

    assert aggregate_response.status_code == 200

    experiment_response = client.get(f"/api/v1/experiments/{experiment['id']}")

    assert experiment_response.status_code == 200
    assert experiment_response.json()["status"] == "completed"
    assert experiment_response.json()["completed_at"] is not None


def test_coordinate_median_experiment_uses_median_aggregation() -> None:
    """The experiment strategy should control round aggregation."""

    experiment = create_experiment(
        minimum_clients=3,
        rounds=1,
        aggregation_strategy="coordinate_median",
    )

    clients = [
        register_ready_client(
            str(experiment["id"]),
            "median-northstar",
        ),
        register_ready_client(
            str(experiment["id"]),
            "median-atlas",
        ),
        register_ready_client(
            str(experiment["id"]),
            "median-outlier",
        ),
    ]

    training_round = start_round(str(experiment["id"]))

    payloads = [
        ([1.0, 10.0, 2.0], 1000),
        ([2.0, 20.0, 3.0], 1000),
        ([1000.0, -900.0, 500.0], 1000),
    ]

    for registered, (weights, sample_count) in zip(
        clients,
        payloads,
        strict=True,
    ):
        response = submit_update(
            str(experiment["id"]),
            str(training_round["id"]),
            str(registered["id"]),
            weights=weights,
            sample_count=sample_count,
        )
        assert response.status_code == 201

    response = client.post(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/aggregate"
    )

    assert response.status_code == 200

    aggregate = response.json()

    assert aggregate["strategy"] == "coordinate_median"
    assert aggregate["weights"] == pytest.approx([2.0, 10.0, 3.0])


def test_trimmed_mean_experiment_removes_extreme_updates() -> None:
    """Trimmed mean should remove one value from each tail."""

    experiment = create_experiment(
        minimum_clients=5,
        rounds=1,
        aggregation_strategy="trimmed_mean",
    )

    clients = [
        register_ready_client(
            str(experiment["id"]),
            f"trimmed-{index}",
        )
        for index in range(5)
    ]

    training_round = start_round(str(experiment["id"]))

    updates = [
        [-100.0, 100.0, 100.0],
        [1.0, 4.0, 7.0],
        [2.0, 5.0, 8.0],
        [3.0, 6.0, 9.0],
        [500.0, -400.0, -500.0],
    ]

    for registered, weights in zip(
        clients,
        updates,
        strict=True,
    ):
        response = submit_update(
            str(experiment["id"]),
            str(training_round["id"]),
            str(registered["id"]),
            weights=weights,
            sample_count=1000,
        )
        assert response.status_code == 201

    response = client.post(
        f"/api/v1/experiments/{experiment['id']}/rounds/{training_round['id']}/aggregate"
    )

    assert response.status_code == 200

    aggregate = response.json()

    assert aggregate["strategy"] == "trimmed_mean"
    assert aggregate["weights"] == pytest.approx([2.0, 5.0, 8.0])
    assert aggregate["total_sample_count"] == 5000
