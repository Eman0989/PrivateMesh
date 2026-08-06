"""Tests for PrivateMesh system endpoints."""

from fastapi.testclient import TestClient
from privatemesh_api.main import app

client = TestClient(app)


def test_root_returns_service_information() -> None:
    """The root endpoint should identify the running service."""

    response = client.get("/")

    assert response.status_code == 200
    assert response.json() == {
        "name": "PrivateMesh API",
        "status": "running",
        "documentation": "/docs",
    }


def test_health_returns_healthy_status() -> None:
    """The health endpoint should expose a stable response contract."""

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "privatemesh-api",
        "version": "0.1.0",
    }


def test_openapi_document_is_available() -> None:
    """FastAPI should publish the generated OpenAPI specification."""

    response = client.get("/openapi.json")

    assert response.status_code == 200
    assert response.json()["info"]["title"] == "PrivateMesh API"
