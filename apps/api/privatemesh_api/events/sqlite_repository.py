"""SQLite persistence for experiment lifecycle events."""

from uuid import UUID

from privatemesh_api.events.models import (
    ExperimentEvent,
    ExperimentEventType,
)
from privatemesh_api.storage.sqlite import SQLiteDatabase


class SQLiteEventRepository:
    """Persist ordered experiment event streams in SQLite."""

    def __init__(
        self,
        database: SQLiteDatabase,
    ) -> None:
        self._database = database
        self._initialize_schema()

    def _initialize_schema(self) -> None:
        """Create persistent lifecycle event storage when needed."""

        with self._database.connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS events (
                    experiment_id TEXT NOT NULL,
                    sequence INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    PRIMARY KEY (
                        experiment_id,
                        sequence
                    )
                );
                """
            )

    def append(
        self,
        experiment_id: UUID,
        event_type: ExperimentEventType,
        data: dict[str, object] | None = None,
    ) -> ExperimentEvent:
        """Append and return the next event in an experiment stream."""

        with self._database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")

            row = connection.execute(
                """
                SELECT COALESCE(
                    MAX(sequence),
                    0
                ) AS last_sequence
                FROM events
                WHERE experiment_id = ?
                """,
                (str(experiment_id),),
            ).fetchone()

            next_sequence = int(row["last_sequence"]) + 1

            event = ExperimentEvent(
                sequence=next_sequence,
                experiment_id=experiment_id,
                type=event_type,
                data=data or {},
            )

            connection.execute(
                """
                INSERT INTO events (
                    experiment_id,
                    sequence,
                    created_at,
                    payload_json
                )
                VALUES (?, ?, ?, ?)
                """,
                (
                    str(experiment_id),
                    event.sequence,
                    event.created_at.isoformat(),
                    event.model_dump_json(),
                ),
            )

        return event

    def list_for_experiment(
        self,
        experiment_id: UUID,
        *,
        after_sequence: int = 0,
    ) -> list[ExperimentEvent]:
        """Return events occurring after a sequence number."""

        with self._database.connect() as connection:
            rows = connection.execute(
                """
                SELECT payload_json
                FROM events
                WHERE experiment_id = ?
                  AND sequence > ?
                ORDER BY sequence ASC
                """,
                (
                    str(experiment_id),
                    after_sequence,
                ),
            ).fetchall()

        return [
            ExperimentEvent.model_validate_json(
                row["payload_json"],
            )
            for row in rows
        ]

    def clear(self) -> None:
        """Remove all events, primarily for isolated tests."""

        with self._database.connect() as connection:
            connection.execute("DELETE FROM events")
