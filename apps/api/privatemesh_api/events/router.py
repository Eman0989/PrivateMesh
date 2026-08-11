"""Server-sent event routes for live experiment monitoring."""

import json
from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    status,
)
from fastapi.responses import StreamingResponse

from privatemesh_api.coordination.dependencies import (
    get_runtime_event_coordinator,
)
from privatemesh_api.coordination.events import (
    RuntimeEventCoordinator,
)
from privatemesh_api.events.dependencies import (
    get_event_service,
)
from privatemesh_api.events.models import (
    ExperimentEvent,
    ExperimentEventType,
)
from privatemesh_api.events.service import EventService
from privatemesh_api.experiments.dependencies import (
    get_experiment_service,
)
from privatemesh_api.experiments.errors import (
    ExperimentNotFoundError,
)
from privatemesh_api.experiments.service import ExperimentService

router = APIRouter(
    prefix="/api/v1/experiments/{experiment_id}/events",
    tags=["events"],
)

EventServiceDependency = Annotated[
    EventService,
    Depends(get_event_service),
]

RuntimeEventCoordinatorDependency = Annotated[
    RuntimeEventCoordinator,
    Depends(get_runtime_event_coordinator),
]

ExperimentServiceDependency = Annotated[
    ExperimentService,
    Depends(get_experiment_service),
]

TERMINAL_EVENTS = {
    ExperimentEventType.EXPERIMENT_COMPLETED,
    ExperimentEventType.EXPERIMENT_FAILED,
}

EVENT_NOTIFICATION_WAIT_SECONDS = 5.0


def format_sse(event: ExperimentEvent) -> str:
    """Serialize one domain event using the SSE wire format."""

    payload = json.dumps(
        event.model_dump(mode="json"),
        separators=(",", ":"),
    )

    return f"id: {event.sequence}\nevent: {event.type.value}\ndata: {payload}\n\n"


@router.get("")
async def stream_experiment_events(
    experiment_id: UUID,
    request: Request,
    event_service: EventServiceDependency,
    runtime_coordinator: RuntimeEventCoordinatorDependency,
    experiment_service: ExperimentServiceDependency,
    after: int = Query(default=0, ge=0),
) -> StreamingResponse:
    """Stream ordered lifecycle events for one experiment."""

    try:
        experiment_service.get(experiment_id)
    except ExperimentNotFoundError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error

    async def event_stream() -> AsyncIterator[str]:
        last_sequence = after

        async with runtime_coordinator.subscribe(experiment_id) as listener:
            while True:
                if await request.is_disconnected():
                    return

                events = event_service.list_events(
                    experiment_id,
                    after_sequence=last_sequence,
                )

                for event in events:
                    yield format_sse(event)

                    last_sequence = event.sequence

                    if event.type in TERMINAL_EVENTS:
                        return

                if events:
                    continue

                await listener.wait(
                    wait_seconds=EVENT_NOTIFICATION_WAIT_SECONDS,
                )

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
