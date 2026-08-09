"""FastAPI application for the PrivateMesh coordination service."""

from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel

from privatemesh_api import __version__
from privatemesh_api.clients.router import router as clients_router
from privatemesh_api.events.router import router as events_router
from privatemesh_api.experiments.router import router as experiments_router
from privatemesh_api.rounds.router import router as rounds_router


class HealthResponse(BaseModel):
    """Health information returned by the API."""

    status: Literal["ok"]
    service: str
    version: str


app = FastAPI(
    title="PrivateMesh API",
    version=__version__,
    description=(
        "Coordination service for privacy-preserving federated machine-learning experiments."
    ),
)

app.include_router(experiments_router)
app.include_router(clients_router)
app.include_router(rounds_router)
app.include_router(events_router)


@app.get("/", tags=["system"])
async def root() -> dict[str, str]:
    """Return basic service information."""

    return {
        "name": "PrivateMesh API",
        "status": "running",
        "documentation": "/docs",
    }


@app.get("/health", response_model=HealthResponse, tags=["system"])
async def health() -> HealthResponse:
    """Report whether the coordination service is healthy."""

    return HealthResponse(
        status="ok",
        service="privatemesh-api",
        version=__version__,
    )
