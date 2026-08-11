# PrivateMesh Deployment

This guide describes the supported single-host Docker deployment path for PrivateMesh.

The deployment reuses the existing hardened Docker images and adds the production Compose overlay for restart behavior and configurable public HTTP exposure.

## Architecture

```text
Internet / Reverse Proxy
        ↓
Nginx + React
        ↓
FastAPI
   ├── SQLite persistent volume
   └── Redis runtime coordination
```

Only the web container publishes a host port. FastAPI and Redis remain internal to the Compose network.

## Prerequisites

- Linux server or VM
- Git
- Docker Engine
- Docker Compose

## 1. Clone the repository

```bash
git clone https://github.com/Eman0989/PrivateMesh.git
cd PrivateMesh
```

## 2. Create the production environment file

```bash
cp .env.production.example .env.production
```

The default template exposes PrivateMesh on port 80:

```dotenv
PRIVATEMESH_WEB_PORT=80
```

Change the port when another reverse proxy already owns port 80.

## 3. Start PrivateMesh

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  up -d --build
```

## 4. Verify deployment health

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  ps
```

The expected services are `web`, `api`, and `redis`.

With the default production port:

```bash
curl -fsS http://127.0.0.1/
```

## 5. View logs

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  logs -f
```

## 6. Upgrade an existing deployment

Fetch and fast-forward to the desired revision:

```bash
git fetch origin
git switch main
git pull --ff-only origin main
```

Rebuild and reconcile the running services:

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  up -d --build
```

Verify health after every upgrade:

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  ps
```

## 7. Back up SQLite

Use the SQLite backup API rather than copying the live database file directly.

Create a consistent snapshot inside the API container:

```bash
mkdir -p backups

docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  exec -T api python -c "import sqlite3; src=sqlite3.connect('/var/lib/privatemesh/privatemesh.db'); dst=sqlite3.connect('/tmp/privatemesh-backup.db'); src.backup(dst); dst.close(); src.close()"
```

Copy the snapshot to the host:

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  cp api:/tmp/privatemesh-backup.db \
  "./backups/privatemesh-$(date +%Y%m%d-%H%M%S).db"
```

Store backups outside the Docker volume and copy important backups to separate durable storage.

## 8. Restore SQLite

Stop the API before replacing the durable database:

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  stop api
```

Select the backup to restore:

```bash
BACKUP=backups/privatemesh-YYYYMMDD-HHMMSS.db
```

Restore it through a one-off API container using the existing persistent volume:

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  run --rm --no-deps \
  -v "$PWD/$BACKUP:/tmp/restore.db:ro" \
  api python -c "from pathlib import Path; import shutil,sqlite3; db=Path('/var/lib/privatemesh/privatemesh.db'); Path(str(db)+'-wal').unlink(missing_ok=True); Path(str(db)+'-shm').unlink(missing_ok=True); shutil.copyfile('/tmp/restore.db', db); connection=sqlite3.connect(db); print(connection.execute('PRAGMA integrity_check').fetchone()[0]); connection.close()"
```

The integrity check should print `ok`.

Restart the deployment:

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  up -d
```

## 9. Stop the deployment

```bash
docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  down
```

Do not add `-v` unless the persistent PrivateMesh database volume should also be deleted.

## 10. Roll back application code

Check out a known-good tag or commit and rebuild the stack:

```bash
git checkout <known-good-tag-or-commit>

docker compose \
  --env-file .env.production \
  -f compose.yaml \
  -f compose.prod.yaml \
  up -d --build
```

Back up SQLite before any rollback that could interact with a different persistence schema.

## 11. TLS and reverse proxies

The bundled Nginx container serves HTTP. For an internet-facing deployment, terminate TLS in a trusted reverse proxy such as Caddy, Traefik, cloud load-balancing infrastructure, or another managed ingress layer.

The external proxy should forward application traffic to the PrivateMesh web port. The web container already proxies relative `/api` requests to the internal FastAPI service, including the Server-Sent Events path.

Recommended public topology:

```text
Internet
   ↓
TLS reverse proxy / load balancer
   ↓
PrivateMesh web container
   ↓
FastAPI + Redis + SQLite
```

Do not expose the FastAPI or Redis containers directly to the public network.

When a host-level reverse proxy is used, choose a non-conflicting PrivateMesh port in `.env.production` and proxy to that port.

Example:

```dotenv
PRIVATEMESH_WEB_PORT=8080
```

The reverse proxy can then forward HTTPS traffic to `http://127.0.0.1:8080` or the equivalent private host address.

Production TLS configuration, certificates, DNS, firewall rules, authentication, rate limiting, and infrastructure-specific hardening remain responsibilities of the deployment environment.

## Deployment safety checklist

- Keep FastAPI and Redis internal to the Docker network.
- Keep `.env.production` out of version control.
- Back up SQLite before upgrades or rollbacks.
- Verify container health after every deployment.
- Use TLS before exposing PrivateMesh over an untrusted network.
- Store important database backups outside the Docker host.
- Do not use `docker compose down -v` during normal deployment maintenance.
