"""SQLite persistence for federated clients."""

import sqlite3
from uuid import UUID

from privatemesh_api.clients.models import FederatedClient
from privatemesh_api.storage.sqlite import SQLiteDatabase


class SQLiteClientRepository:
    """Persist complete federated client models in SQLite."""

    def __init__(
        self,
        database: SQLiteDatabase,
    ) -> None:
        self._database = database
        self._initialize_schema()

    def _initialize_schema(self) -> None:
        """Create client storage and lookup indexes when needed."""

        with self._database.connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS clients (
                    id TEXT PRIMARY KEY,
                    experiment_id TEXT NOT NULL,
                    client_key TEXT NOT NULL,
                    connected_at TEXT NOT NULL,
                    payload_json TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS
                    idx_clients_experiment_connected
                ON clients(
                    experiment_id,
                    connected_at ASC
                );

                CREATE INDEX IF NOT EXISTS
                    idx_clients_experiment_key
                ON clients(
                    experiment_id,
                    client_key
                );
                """
            )

    def create(
        self,
        client: FederatedClient,
    ) -> FederatedClient:
        """Store and return a newly registered client."""

        try:
            with self._database.connect() as connection:
                connection.execute(
                    """
                    INSERT INTO clients (
                        id,
                        experiment_id,
                        client_key,
                        connected_at,
                        payload_json
                    )
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        str(client.id),
                        str(client.experiment_id),
                        client.client_key,
                        client.connected_at.isoformat(),
                        client.model_dump_json(),
                    ),
                )
        except sqlite3.IntegrityError as exc:
            raise ValueError(f"Client {client.id} already exists.") from exc

        return client

    def get(
        self,
        client_id: UUID,
    ) -> FederatedClient | None:
        """Return a client by identifier when it exists."""

        with self._database.connect() as connection:
            row = connection.execute(
                """
                SELECT payload_json
                FROM clients
                WHERE id = ?
                """,
                (str(client_id),),
            ).fetchone()

        if row is None:
            return None

        return FederatedClient.model_validate_json(
            row["payload_json"],
        )

    def find_by_key(
        self,
        experiment_id: UUID,
        client_key: str,
    ) -> FederatedClient | None:
        """Find a client key within one experiment."""

        with self._database.connect() as connection:
            row = connection.execute(
                """
                SELECT payload_json
                FROM clients
                WHERE experiment_id = ?
                  AND client_key = ?
                LIMIT 1
                """,
                (
                    str(experiment_id),
                    client_key,
                ),
            ).fetchone()

        if row is None:
            return None

        return FederatedClient.model_validate_json(
            row["payload_json"],
        )

    def list_for_experiment(
        self,
        experiment_id: UUID,
    ) -> list[FederatedClient]:
        """Return clients belonging to one experiment."""

        with self._database.connect() as connection:
            rows = connection.execute(
                """
                SELECT payload_json
                FROM clients
                WHERE experiment_id = ?
                ORDER BY connected_at ASC
                """,
                (str(experiment_id),),
            ).fetchall()

        return [
            FederatedClient.model_validate_json(
                row["payload_json"],
            )
            for row in rows
        ]

    def save(
        self,
        client: FederatedClient,
    ) -> FederatedClient:
        """Insert or replace a federated client."""

        with self._database.connect() as connection:
            connection.execute(
                """
                INSERT INTO clients (
                    id,
                    experiment_id,
                    client_key,
                    connected_at,
                    payload_json
                )
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    experiment_id = excluded.experiment_id,
                    client_key = excluded.client_key,
                    connected_at = excluded.connected_at,
                    payload_json = excluded.payload_json
                """,
                (
                    str(client.id),
                    str(client.experiment_id),
                    client.client_key,
                    client.connected_at.isoformat(),
                    client.model_dump_json(),
                ),
            )

        return client

    def clear(self) -> None:
        """Remove all clients, primarily for isolated tests."""

        with self._database.connect() as connection:
            connection.execute("DELETE FROM clients")
