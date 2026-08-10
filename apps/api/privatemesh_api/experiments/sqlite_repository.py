"""SQLite persistence for federated experiments."""

import sqlite3
from uuid import UUID

from privatemesh_api.experiments.models import Experiment
from privatemesh_api.storage.sqlite import SQLiteDatabase


class SQLiteExperimentRepository:
    """Persist complete experiment models in SQLite."""

    def __init__(
        self,
        database: SQLiteDatabase,
    ) -> None:
        self._database = database
        self._initialize_schema()

    def _initialize_schema(self) -> None:
        """Create the experiment table when it does not already exist."""

        with self._database.connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS experiments (
                    id TEXT PRIMARY KEY,
                    created_at TEXT NOT NULL,
                    payload_json TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS
                    idx_experiments_created_at
                ON experiments(created_at DESC);
                """
            )

    def create(
        self,
        experiment: Experiment,
    ) -> Experiment:
        """Store and return a new experiment."""

        try:
            with self._database.connect() as connection:
                connection.execute(
                    """
                    INSERT INTO experiments (
                        id,
                        created_at,
                        payload_json
                    )
                    VALUES (?, ?, ?)
                    """,
                    (
                        str(experiment.id),
                        experiment.created_at.isoformat(),
                        experiment.model_dump_json(),
                    ),
                )
        except sqlite3.IntegrityError as exc:
            raise ValueError(f"Experiment {experiment.id} already exists.") from exc

        return experiment

    def get(
        self,
        experiment_id: UUID,
    ) -> Experiment | None:
        """Return an experiment by ID when it exists."""

        with self._database.connect() as connection:
            row = connection.execute(
                """
                SELECT payload_json
                FROM experiments
                WHERE id = ?
                """,
                (str(experiment_id),),
            ).fetchone()

        if row is None:
            return None

        return Experiment.model_validate_json(
            row["payload_json"],
        )

    def list_all(
        self,
    ) -> list[Experiment]:
        """Return experiments ordered from newest to oldest."""

        with self._database.connect() as connection:
            rows = connection.execute(
                """
                SELECT payload_json
                FROM experiments
                ORDER BY created_at DESC
                """
            ).fetchall()

        return [
            Experiment.model_validate_json(
                row["payload_json"],
            )
            for row in rows
        ]

    def save(
        self,
        experiment: Experiment,
    ) -> Experiment:
        """Insert or replace an experiment."""

        with self._database.connect() as connection:
            connection.execute(
                """
                INSERT INTO experiments (
                    id,
                    created_at,
                    payload_json
                )
                VALUES (?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    created_at = excluded.created_at,
                    payload_json = excluded.payload_json
                """,
                (
                    str(experiment.id),
                    experiment.created_at.isoformat(),
                    experiment.model_dump_json(),
                ),
            )

        return experiment

    def clear(self) -> None:
        """Remove all experiments, primarily for isolated tests."""

        with self._database.connect() as connection:
            connection.execute("DELETE FROM experiments")
