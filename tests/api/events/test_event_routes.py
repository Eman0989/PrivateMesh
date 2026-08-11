"""API tests for live experiment event streams."""

from collections.abc import Iterator
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from privatemesh_api.events.dependencies import (
    event_repository,
    event_service,
)
from privatemesh_api.events.models import (
    ExperimentEventType,
)
from privatemesh_api.experiments.dependencies import (
    experiment_repository,
)
from privatemesh_api.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_repositories() -> Iterator[None]:
    """Keep event-stream tests isolated."""

    event_repository.clear()
    experiment_repository.clear()

    yield

    event_repository.clear()
    experiment_repository.clear()


def create_experiment() -> dict[str, object]:
    """Create an experiment through the public API."""

    response = client.post(
        "/api/v1/experiments",
        json={
            "name": "Live monitoring test",
            "rounds": 1,
            "minimum_clients": 2,
            "aggregation_strategy": "fedavg",
        },
    )

    assert response.status_code == 201

    return response.json()


def test_event_repository_assigns_monotonic_sequences() -> None:
    """Every experiment stream should have increasing sequence IDs."""

    experiment_id = uuid4()

    first = event_service.publish(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
    )

    second = event_service.publish(
        experiment_id,
        ExperimentEventType.EXPERIMENT_STARTED,
    )

    assert first.sequence == 1
    assert second.sequence == 2


def test_event_service_can_resume_after_sequence() -> None:
    """Clients should be able to replay only unseen events."""

    experiment_id = uuid4()

    event_service.publish(
        experiment_id,
        ExperimentEventType.EXPERIMENT_CREATED,
    )

    event_service.publish(
        experiment_id,
        ExperimentEventType.EXPERIMENT_STARTED,
    )

    events = event_service.list_events(
        experiment_id,
        after_sequence=1,
    )

    assert len(events) == 1
    assert events[0].sequence == 2
    assert events[0].type == ExperimentEventType.EXPERIMENT_STARTED


def test_sse_stream_returns_ordered_events() -> None:
    """The endpoint should serialize stored lifecycle events."""

    experiment = create_experiment()
    experiment_id = UUID(str(experiment["id"]))

    event_service.publish(
        experiment_id,
        ExperimentEventType.EXPERIMENT_COMPLETED,
        {
            "rounds": 1,
        },
    )

    response = client.get(f"/api/v1/experiments/{experiment_id}/events")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    body = response.text

    assert "id: 1" in body
    assert "event: experiment_created" in body
    assert "id: 2" in body
    assert "event: experiment_completed" in body


def test_sse_stream_closes_after_experiment_failure() -> None:
    """A terminal failure event should close the SSE response."""

    experiment = create_experiment()
    experiment_id = UUID(str(experiment["id"]))

    event_service.publish(
        experiment_id,
        ExperimentEventType.EXPERIMENT_FAILED,
        {
            "status": "failed",
        },
    )

    response = client.get(
        f"/api/v1/experiments/{experiment_id}/events"
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith(
        "text/event-stream"
    )
    assert "event: experiment_created" in response.text
    assert "event: experiment_failed" in response.text


def test_sse_stream_can_resume_after_sequence() -> None:
    """The after query should skip events already consumed."""

    experiment = create_experiment()
    experiment_id = UUID(str(experiment["id"]))

    event_service.publish(
        experiment_id,
        ExperimentEventType.EXPERIMENT_COMPLETED,
    )

    response = client.get(f"/api/v1/experiments/{experiment_id}/events?after=1")

    assert response.status_code == 200
    assert "event: experiment_created" not in response.text
    assert "id: 2" in response.text
    assert "event: experiment_completed" in response.text


def test_unknown_experiment_event_stream_returns_404() -> None:
    """Streams should not be created for unknown experiments."""

    response = client.get(f"/api/v1/experiments/{uuid4()}/events")

    assert response.status_code == 404
