"""HTTP routes for federated-learning experiments."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from privatemesh_api.experiments.dependencies import (
    get_experiment_failure_recovery_service,
    get_experiment_service,
)
from privatemesh_api.experiments.errors import (
    ExperimentNotFoundError,
    ExperimentStateError,
)
from privatemesh_api.experiments.models import Experiment, ExperimentCreate
from privatemesh_api.experiments.recovery import (
    ExperimentFailureRecoveryService,
)
from privatemesh_api.experiments.service import ExperimentService

router = APIRouter(
    prefix="/api/v1",
    tags=["experiments"],
)

ExperimentServiceDependency = Annotated[
    ExperimentService,
    Depends(get_experiment_service),
]

ExperimentFailureRecoveryDependency = Annotated[
    ExperimentFailureRecoveryService,
    Depends(get_experiment_failure_recovery_service),
]


@router.post(
    "/experiments",
    response_model=Experiment,
    status_code=status.HTTP_201_CREATED,
)
def create_experiment(
    payload: ExperimentCreate,
    service: ExperimentServiceDependency,
) -> Experiment:
    """Create a new federated-learning experiment."""

    return service.create(payload)


@router.get(
    "/experiments",
    response_model=list[Experiment],
)
def list_experiments(
    service: ExperimentServiceDependency,
) -> list[Experiment]:
    """Return all experiments ordered from newest to oldest."""

    return service.list_all()


@router.get(
    "/experiments/{experiment_id}",
    response_model=Experiment,
)
def get_experiment(
    experiment_id: UUID,
    service: ExperimentServiceDependency,
) -> Experiment:
    """Return one experiment by its identifier."""

    try:
        return service.get(experiment_id)
    except ExperimentNotFoundError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error


@router.post(
    "/experiments/{experiment_id}/start",
    response_model=Experiment,
)
def start_experiment(
    experiment_id: UUID,
    service: ExperimentServiceDependency,
) -> Experiment:
    """Open a draft experiment for federated clients."""

    try:
        return service.start(experiment_id)
    except ExperimentNotFoundError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except ExperimentStateError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error


@router.post(
    "/experiments/{experiment_id}/fail",
    response_model=Experiment,
)
def fail_experiment(
    experiment_id: UUID,
    service: ExperimentFailureRecoveryDependency,
) -> Experiment:
    """Terminally fail an unfinished federated experiment."""

    try:
        return service.fail(experiment_id)
    except ExperimentNotFoundError as error:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error
    except ExperimentStateError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error
