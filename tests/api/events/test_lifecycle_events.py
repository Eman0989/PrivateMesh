"""End-to-end tests for automatic experiment lifecycle events."""

from collections.abc import Iterator
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from privatemesh_api.clients.dependencies import client_repository
from privatemesh_api.events.dependencies import (
    event_repository,
    event_service,
)
from privatemesh_api.events.models import ExperimentEventType
from privatemesh_api.experiments.dependencies import experiment_repository
from privatemesh_api.main import app
from privatemesh_api.rounds.dependencies import round_repository

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_repositories() -> Iterator[None]:
    """Keep lifecycle event tests isolated."""

    round_repository.clear()
    client_repository.clear()
    event_repository.clear()
    experiment_repository.clear()

    yield

    round_repository.clear()
    client_repository.clear()
    event_repository.clear()
    experiment_repository.clear()


def test_complete_round_emits_ordered_lifecycle_events() -> None:
    """A one-round federation should emit its complete lifecycle."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Event federation",
            "rounds": 1,
            "minimum_clients": 2,
            "aggregation_strategy": "fedavg",
        },
    )
    assert response.status_code == 201

    experiment = response.json()
    experiment_id = str(experiment["id"])

    response = client.post(f"/api/v1/experiments/{experiment_id}/start")
    assert response.status_code == 200

    registered_clients: list[dict[str, object]] = []

    for key in ("northstar-events", "atlas-events"):
        response = client.post(
            f"/api/v1/experiments/{experiment_id}/clients",
            json={
                "client_key": key,
                "display_name": key,
                "organization": key,
                "dataset_size": 1000,
                "feature_count": 3,
            },
        )
        assert response.status_code == 201

        registered = response.json()
        registered_clients.append(registered)

        response = client.post(
            f"/api/v1/experiments/{experiment_id}/clients/{registered['id']}/ready"
        )
        assert response.status_code == 200

    response = client.post(f"/api/v1/experiments/{experiment_id}/rounds")
    assert response.status_code == 201

    training_round = response.json()
    round_id = str(training_round["id"])

    for index, registered in enumerate(registered_clients):
        response = client.post(
            f"/api/v1/experiments/{experiment_id}"
            f"/rounds/{round_id}"
            f"/clients/{registered['id']}/updates",
            json={
                "sample_count": 1000,
                "weights": [
                    0.1 + index,
                    0.2 + index,
                    0.3 + index,
                ],
                "bias": 0.05,
                "training_loss": 0.4 - index * 0.05,
                "training_accuracy": 0.8 + index * 0.05,
            },
        )
        assert response.status_code == 201

    response = client.post(f"/api/v1/experiments/{experiment_id}/rounds/{round_id}/aggregate")
    assert response.status_code == 200

    events = event_service.list_events(
        UUID(experiment_id),
    )

    assert [event.sequence for event in events] == list(range(1, len(events) + 1))

    assert [event.type for event in events] == [
        ExperimentEventType.EXPERIMENT_CREATED,
        ExperimentEventType.EXPERIMENT_STARTED,
        ExperimentEventType.CLIENT_REGISTERED,
        ExperimentEventType.CLIENT_READY,
        ExperimentEventType.CLIENT_REGISTERED,
        ExperimentEventType.CLIENT_READY,
        ExperimentEventType.ROUND_STARTED,
        ExperimentEventType.CLIENT_TRAINING,
        ExperimentEventType.CLIENT_TRAINING,
        ExperimentEventType.CLIENT_SUBMITTED,
        ExperimentEventType.CLIENT_SUBMITTED,
        ExperimentEventType.AGGREGATION_STARTED,
        ExperimentEventType.ROUND_COMPLETED,
        ExperimentEventType.EXPERIMENT_COMPLETED,
    ]

    round_completed = events[-2]

    assert round_completed.data["round_number"] == 1
    assert round_completed.data["contributor_count"] == 2
    assert round_completed.data["total_sample_count"] == 2000

    assert events[-1].type == (ExperimentEventType.EXPERIMENT_COMPLETED)
