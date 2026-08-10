"""SQLite persistence for training rounds and model updates."""

import sqlite3
from uuid import UUID

from privatemesh_api.rounds.errors import (
    DuplicateAggregationError,
    DuplicateRoundError,
    DuplicateUpdateError,
)
from privatemesh_api.rounds.models import (
    AggregatedModel,
    LocalModelUpdate,
    TrainingRound,
)
from privatemesh_api.storage.sqlite import SQLiteDatabase


class SQLiteRoundRepository:
    """Persist round, update, and aggregation state in SQLite."""

    def __init__(
        self,
        database: SQLiteDatabase,
    ) -> None:
        self._database = database
        self._initialize_schema()

    def _initialize_schema(self) -> None:
        """Create persistent round tables and lookup indexes."""

        with self._database.connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS rounds (
                    id TEXT PRIMARY KEY,
                    experiment_id TEXT NOT NULL,
                    round_number INTEGER NOT NULL,
                    payload_json TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS
                    idx_rounds_experiment_number
                ON rounds(
                    experiment_id,
                    round_number ASC
                );

                CREATE TABLE IF NOT EXISTS updates (
                    round_id TEXT NOT NULL,
                    client_id TEXT NOT NULL,
                    submitted_at TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    PRIMARY KEY (
                        round_id,
                        client_id
                    )
                );

                CREATE INDEX IF NOT EXISTS
                    idx_updates_round_submitted
                ON updates(
                    round_id,
                    submitted_at ASC
                );

                CREATE TABLE IF NOT EXISTS aggregates (
                    round_id TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL
                );
                """
            )

    def create_round(
        self,
        training_round: TrainingRound,
    ) -> TrainingRound:
        """Store a new training round."""

        with self._database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")

            duplicate = connection.execute(
                """
                SELECT 1
                FROM rounds
                WHERE experiment_id = ?
                  AND round_number = ?
                LIMIT 1
                """,
                (
                    str(training_round.experiment_id),
                    training_round.round_number,
                ),
            ).fetchone()

            if duplicate is not None:
                raise DuplicateRoundError(
                    f"The experiment already contains round {training_round.round_number}."
                )

            connection.execute(
                """
                INSERT INTO rounds (
                    id,
                    experiment_id,
                    round_number,
                    payload_json
                )
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    experiment_id = excluded.experiment_id,
                    round_number = excluded.round_number,
                    payload_json = excluded.payload_json
                """,
                (
                    str(training_round.id),
                    str(training_round.experiment_id),
                    training_round.round_number,
                    training_round.model_dump_json(),
                ),
            )

        return training_round

    def get_round(
        self,
        round_id: UUID,
    ) -> TrainingRound | None:
        """Return a round by identifier."""

        with self._database.connect() as connection:
            row = connection.execute(
                """
                SELECT payload_json
                FROM rounds
                WHERE id = ?
                """,
                (str(round_id),),
            ).fetchone()

        if row is None:
            return None

        return TrainingRound.model_validate_json(
            row["payload_json"],
        )

    def list_for_experiment(
        self,
        experiment_id: UUID,
    ) -> list[TrainingRound]:
        """Return experiment rounds in numerical order."""

        with self._database.connect() as connection:
            rows = connection.execute(
                """
                SELECT payload_json
                FROM rounds
                WHERE experiment_id = ?
                ORDER BY round_number ASC
                """,
                (str(experiment_id),),
            ).fetchall()

        return [
            TrainingRound.model_validate_json(
                row["payload_json"],
            )
            for row in rows
        ]

    def save_round(
        self,
        training_round: TrainingRound,
    ) -> TrainingRound:
        """Insert or replace a round."""

        with self._database.connect() as connection:
            connection.execute(
                """
                INSERT INTO rounds (
                    id,
                    experiment_id,
                    round_number,
                    payload_json
                )
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    experiment_id = excluded.experiment_id,
                    round_number = excluded.round_number,
                    payload_json = excluded.payload_json
                """,
                (
                    str(training_round.id),
                    str(training_round.experiment_id),
                    training_round.round_number,
                    training_round.model_dump_json(),
                ),
            )

        return training_round

    def create_update(
        self,
        update: LocalModelUpdate,
    ) -> LocalModelUpdate:
        """Store one client update."""

        try:
            with self._database.connect() as connection:
                connection.execute(
                    """
                    INSERT INTO updates (
                        round_id,
                        client_id,
                        submitted_at,
                        payload_json
                    )
                    VALUES (?, ?, ?, ?)
                    """,
                    (
                        str(update.round_id),
                        str(update.client_id),
                        update.submitted_at.isoformat(),
                        update.model_dump_json(),
                    ),
                )
        except sqlite3.IntegrityError as exc:
            raise DuplicateUpdateError(
                f"Client {update.client_id} has already "
                f"submitted an update for round {update.round_id}."
            ) from exc

        return update

    def get_update(
        self,
        round_id: UUID,
        client_id: UUID,
    ) -> LocalModelUpdate | None:
        """Return one participant update."""

        with self._database.connect() as connection:
            row = connection.execute(
                """
                SELECT payload_json
                FROM updates
                WHERE round_id = ?
                  AND client_id = ?
                """,
                (
                    str(round_id),
                    str(client_id),
                ),
            ).fetchone()

        if row is None:
            return None

        return LocalModelUpdate.model_validate_json(
            row["payload_json"],
        )

    def list_updates(
        self,
        round_id: UUID,
    ) -> list[LocalModelUpdate]:
        """Return updates ordered by submission time."""

        with self._database.connect() as connection:
            rows = connection.execute(
                """
                SELECT payload_json
                FROM updates
                WHERE round_id = ?
                ORDER BY submitted_at ASC
                """,
                (str(round_id),),
            ).fetchall()

        return [
            LocalModelUpdate.model_validate_json(
                row["payload_json"],
            )
            for row in rows
        ]

    def create_aggregate(
        self,
        aggregate: AggregatedModel,
    ) -> AggregatedModel:
        """Store the global model produced by a round."""

        try:
            with self._database.connect() as connection:
                connection.execute(
                    """
                    INSERT INTO aggregates (
                        round_id,
                        payload_json
                    )
                    VALUES (?, ?)
                    """,
                    (
                        str(aggregate.round_id),
                        aggregate.model_dump_json(),
                    ),
                )
        except sqlite3.IntegrityError as exc:
            raise DuplicateAggregationError(
                f"Round {aggregate.round_id} has already been aggregated."
            ) from exc

        return aggregate

    def get_aggregate(
        self,
        round_id: UUID,
    ) -> AggregatedModel | None:
        """Return the global model for a round."""

        with self._database.connect() as connection:
            row = connection.execute(
                """
                SELECT payload_json
                FROM aggregates
                WHERE round_id = ?
                """,
                (str(round_id),),
            ).fetchone()

        if row is None:
            return None

        return AggregatedModel.model_validate_json(
            row["payload_json"],
        )

    def clear(self) -> None:
        """Remove all persistent round state."""

        with self._database.connect() as connection:
            connection.executescript(
                """
                DELETE FROM aggregates;
                DELETE FROM updates;
                DELETE FROM rounds;
                """
            )
