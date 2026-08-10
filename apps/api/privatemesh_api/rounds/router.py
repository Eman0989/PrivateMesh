"""HTTP routes for federated training rounds."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from privatemesh_api.clients.errors import (
    ClientNotFoundError,
    ClientStateError,
)
from privatemesh_api.experiments.errors import ExperimentNotFoundError
from privatemesh_api.rounds.dependencies import get_round_service
from privatemesh_api.rounds.errors import (
    AggregationNotFoundError,
    DuplicateAggregationError,
    DuplicateRoundError,
    DuplicateUpdateError,
    InsufficientReadyClientsError,
    ModelDimensionError,
    RoundNotFoundError,
    RoundParticipantError,
    RoundStateError,
    SampleCountError,
)
from privatemesh_api.rounds.models import (
    AggregatedModel,
    LocalModelUpdateCreate,
    PublicModelUpdate,
    TrainingRound,
    UpdateSubmissionResult,
)
from privatemesh_api.rounds.service import RoundService

router = APIRouter(
    prefix="/api/v1/experiments/{experiment_id}/rounds",
    tags=["rounds"],
)

RoundServiceDependency = Annotated[
    RoundService,
    Depends(get_round_service),
]


def not_found(error: LookupError) -> HTTPException:
    """Convert a domain lookup error into HTTP 404."""

    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=str(error),
    )


@router.post(
    "",
    response_model=TrainingRound,
    status_code=status.HTTP_201_CREATED,
)
def start_round(
    experiment_id: UUID,
    service: RoundServiceDependency,
) -> TrainingRound:
    """Start the next federated training round."""

    try:
        return service.start_round(experiment_id)
    except ExperimentNotFoundError as error:
        raise not_found(error) from error
    except (
        DuplicateRoundError,
        InsufficientReadyClientsError,
        RoundStateError,
        ClientStateError,
    ) as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error
    except ModelDimensionError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(error),
        ) from error


@router.get(
    "",
    response_model=list[TrainingRound],
)
def list_rounds(
    experiment_id: UUID,
    service: RoundServiceDependency,
) -> list[TrainingRound]:
    """Return all rounds for an experiment."""

    try:
        return service.list_rounds(experiment_id)
    except ExperimentNotFoundError as error:
        raise not_found(error) from error


@router.get(
    "/{round_id}",
    response_model=TrainingRound,
)
def get_round(
    experiment_id: UUID,
    round_id: UUID,
    service: RoundServiceDependency,
) -> TrainingRound:
    """Return one federated training round."""

    try:
        return service.get_round(experiment_id, round_id)
    except (
        ExperimentNotFoundError,
        RoundNotFoundError,
    ) as error:
        raise not_found(error) from error


@router.get(
    "/{round_id}/updates",
    response_model=list[PublicModelUpdate],
)
def list_updates(
    experiment_id: UUID,
    round_id: UUID,
    service: RoundServiceDependency,
) -> list[PublicModelUpdate]:
    """Return public update views submitted to a round."""

    try:
        return service.list_updates(experiment_id, round_id)
    except (
        ExperimentNotFoundError,
        RoundNotFoundError,
    ) as error:
        raise not_found(error) from error


@router.post(
    "/{round_id}/clients/{client_id}/updates",
    response_model=UpdateSubmissionResult,
    status_code=status.HTTP_201_CREATED,
)
def submit_update(
    experiment_id: UUID,
    round_id: UUID,
    client_id: UUID,
    payload: LocalModelUpdateCreate,
    service: RoundServiceDependency,
) -> UpdateSubmissionResult:
    """Submit one client's locally trained model update."""

    try:
        return service.submit_update(
            experiment_id,
            round_id,
            client_id,
            payload,
        )
    except (
        ExperimentNotFoundError,
        RoundNotFoundError,
        ClientNotFoundError,
    ) as error:
        raise not_found(error) from error
    except RoundParticipantError as error:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(error),
        ) from error
    except (
        DuplicateUpdateError,
        RoundStateError,
        ClientStateError,
    ) as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error
    except (
        ModelDimensionError,
        SampleCountError,
    ) as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(error),
        ) from error


@router.post(
    "/{round_id}/aggregate",
    response_model=AggregatedModel,
)
def aggregate_round(
    experiment_id: UUID,
    round_id: UUID,
    service: RoundServiceDependency,
) -> AggregatedModel:
    """Produce the global model using federated averaging."""

    try:
        return service.aggregate_round(
            experiment_id,
            round_id,
        )
    except (
        ExperimentNotFoundError,
        RoundNotFoundError,
    ) as error:
        raise not_found(error) from error
    except (
        RoundStateError,
        ClientStateError,
        DuplicateAggregationError,
    ) as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error


@router.get(
    "/{round_id}/aggregate",
    response_model=AggregatedModel,
)
def get_aggregate(
    experiment_id: UUID,
    round_id: UUID,
    service: RoundServiceDependency,
) -> AggregatedModel:
    """Return the global model generated by a round."""

    try:
        return service.get_aggregate(
            experiment_id,
            round_id,
        )
    except (
        ExperimentNotFoundError,
        RoundNotFoundError,
        AggregationNotFoundError,
    ) as error:
        raise not_found(error) from error
