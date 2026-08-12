# Contributing to PrivateMesh

Thank you for your interest in contributing to PrivateMesh.

PrivateMesh is a browser-native federated-learning security and privacy laboratory. Contributions should preserve its educational clarity, reproducibility, and documented security boundaries.

## Development principles

When contributing:

- keep changes focused and reviewable
- preserve existing behavior unless a change explicitly requires otherwise
- add or update tests for behavioral changes
- avoid unnecessary dependencies
- keep privacy and security boundaries explicit
- distinguish educational simulations from production security guarantees
- never commit secrets, credentials, databases, logs, or real environment files

## Repository structure

- `apps/web` — React/TypeScript frontend, browser participants, simulations, replay, and visualization
- `apps/api` — FastAPI coordination and persistence layer
- `tests` — backend tests
- `docs` — architecture, demo, and deployment documentation
- `infra/docker` — Docker and Nginx configuration
- `.github/workflows` — CI configuration

## Validation

Before submitting a pull request, run:

```bash
npm run check
git diff --check
```

For deployment-related changes, also run:

```bash
docker compose config --quiet

docker compose \
  --env-file .env.production.example \
  -f compose.yaml \
  -f compose.prod.yaml \
  config --quiet
```

## Testing expectations

New functionality should normally include focused tests for expected behavior and relevant failure conditions.

Do not weaken existing assertions merely to make a change pass.

## Security-sensitive changes

Take additional care with changes involving:

- federated update submission and aggregation
- poisoning attacks and defenses
- differential privacy
- secure aggregation
- lifecycle events and SSE streaming
- Redis coordination
- SQLite persistence
- Docker exposure and reverse-proxy behavior
- failure recovery

PrivateMesh's differential-privacy and secure-aggregation mechanisms are educational implementations. Do not describe them as production privacy or cryptographic guarantees unless the implementation has actually changed accordingly.

## Pull requests

Keep pull requests focused on one coherent change.

Include:

- a concise problem statement
- a summary of the implementation
- relevant tests
- validation results
- documentation updates when public behavior changes

## Commit hygiene

Do not commit:

- real `.env` files
- API keys or credentials
- SQLite databases
- Redis data
- generated logs
- local virtual environments
- private datasets

## Security reports

Do not open a public issue for suspected security vulnerabilities. Follow `SECURITY.md`.

## License

By contributing to PrivateMesh, you agree that your contributions will be licensed under the Apache License 2.0.
