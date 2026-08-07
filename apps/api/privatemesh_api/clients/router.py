"""HTTP routes for federated client registration."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from privatemesh_api.clients.dependencies import get_client_service
from privatemesh_api.clients.errors import (
    ClientNotFoundError,
    ClientRegistrationClosedError,
    ClientStateError,
    DuplicateClientError,
)
from privatemesh_api.clients.models import (
    ClientReadiness,
    ClientRegister,
    FederatedClient,
)
from privatemesh_api.clients.service import ClientService
from privatemesh_api.experiments.errors import ExperimentNotFoundError

router = APIRouter(
    prefix="/api/v1/experiments/{experiment_id}/clients",
    tags=["clients"],
)

ClientServiceDependency = Annotated[
    ClientService,
    Depends(get_client_service),
]


def not_found_response(error: LookupError) -> HTTPException:
    """Convert a domain lookup error into an HTTP response."""

    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=str(error),
    )


@router.post(
    "",
    response_model=FederatedClient,
    status_code=status.HTTP_201_CREATED,
)
def register_client(
    experiment_id: UUID,
    payload: ClientRegister,
    service: ClientServiceDependency,
) -> FederatedClient:
    """Register a federated client with an experiment."""

    try:
        return service.register(experiment_id, payload)
    except ExperimentNotFoundError as error:
        raise not_found_response(error) from error
    except DuplicateClientError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error
    except ClientRegistrationClosedError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error


@router.get(
    "",
    response_model=list[FederatedClient],
)
def list_clients(
    experiment_id: UUID,
    service: ClientServiceDependency,
) -> list[FederatedClient]:
    """Return all clients registered with an experiment."""

    try:
        return service.list_for_experiment(experiment_id)
    except ExperimentNotFoundError as error:
        raise not_found_response(error) from error


@router.get(
    "/readiness",
    response_model=ClientReadiness,
)
def get_readiness(
    experiment_id: UUID,
    service: ClientServiceDependency,
) -> ClientReadiness:
    """Return the current readiness summary for an experiment."""

    try:
        return service.readiness(experiment_id)
    except ExperimentNotFoundError as error:
        raise not_found_response(error) from error


@router.get(
    "/{client_id}",
    response_model=FederatedClient,
)
def get_client(
    experiment_id: UUID,
    client_id: UUID,
    service: ClientServiceDependency,
) -> FederatedClient:
    """Return one federated client."""

    try:
        return service.get(experiment_id, client_id)
    except (ExperimentNotFoundError, ClientNotFoundError) as error:
        raise not_found_response(error) from error


@router.post(
    "/{client_id}/ready",
    response_model=FederatedClient,
)
def mark_client_ready(
    experiment_id: UUID,
    client_id: UUID,
    service: ClientServiceDependency,
) -> FederatedClient:
    """Mark a connected client as ready for training."""

    try:
        return service.mark_ready(experiment_id, client_id)
    except (ExperimentNotFoundError, ClientNotFoundError) as error:
        raise not_found_response(error) from error
    except ClientStateError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error
