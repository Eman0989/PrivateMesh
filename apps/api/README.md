# PrivateMesh API

The PrivateMesh API coordinates federated-learning experiments and provides
communication between browser clients and the global aggregation service.

## Current endpoints

- GET / — service information
- GET /health — service health
- GET /docs — interactive API documentation
- GET /openapi.json — OpenAPI specification

## Local development

From the repository root, activate the Python environment and run:

    source .venv/bin/activate
    npm run dev:api

The API will run at http://127.0.0.1:8000.
