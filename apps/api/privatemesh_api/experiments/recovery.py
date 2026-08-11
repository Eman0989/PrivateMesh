"""Atomic terminal failure recovery for federated experiments."""

from datetime import UTC, datetime
from uuid import UUID

from privatemesh_api.coordination.events import (
    EventNotification,
    RuntimeEventCoordinator,
)
from privatemesh_api.events.models import (
    ExperimentEvent,
    ExperimentEventType,
)
from privatemesh_api.experiments.errors import (
    ExperimentNotFoundError,
    ExperimentStateError,
)
from privatemesh_api.experiments.models import (
    Experiment,
    ExperimentStatus,
)
from privatemesh_api.rounds.models import (
    RoundStatus,
    TrainingRound,
)
from privatemesh_api.storage.sqlite import SQLiteDatabase


_ACTIVE_ROUND_STATUSES = {
    RoundStatus.COLLECTING_UPDATES,
    RoundStatus.READY_TO_AGGREGATE,
    RoundStatus.AGGREGATING,
}


class ExperimentFailureRecoveryService:
    """Persist experiment and active-round failure in one transaction."""

    def __init__(
        self,
        database: SQLiteDatabase,
        coordinator: RuntimeEventCoordinator,
    ) -> None:
        self._database = database
        self._coordinator = coordinator

    def fail(
        self,
        experiment_id: UUID,
    ) -> Experiment:
        """Move an unfinished experiment into its terminal failed state."""

        notifications: list[EventNotification] = []

        with self._database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")

            experiment_row = connection.execute(
                """
                SELECT payload_json
                FROM experiments
                WHERE id = ?
                """,
                (str(experiment_id),),
            ).fetchone()

            if experiment_row is None:
                raise ExperimentNotFoundError(
                    f"Experiment {experiment_id} was not found."
                )

            experiment = Experiment.model_validate_json(
                experiment_row["payload_json"],
            )

            if experiment.status == ExperimentStatus.FAILED:
                return experiment

            if experiment.status == ExperimentStatus.COMPLETED:
                raise ExperimentStateError(
                    "Completed experiments cannot be failed."
                )

            failed_at = datetime.now(UTC)

            round_rows = connection.execute(
                """
                SELECT payload_json
                FROM rounds
                WHERE experiment_id = ?
                ORDER BY round_number DESC
                """,
                (str(experiment_id),),
            ).fetchall()

            active_round: TrainingRound | None = None

            for row in round_rows:
                training_round = TrainingRound.model_validate_json(
                    row["payload_json"],
                )

                if training_round.status in _ACTIVE_ROUND_STATUSES:
                    active_round = training_round
                    break

            if active_round is not None:
                failed_round = active_round.model_copy(
                    update={
                        "status": RoundStatus.FAILED,
                        "completed_at": failed_at,
                    }
                )

                connection.execute(
                    """
                    UPDATE rounds
                    SET payload_json = ?
                    WHERE id = ?
                    """,
                    (
                        failed_round.model_dump_json(),
                        str(failed_round.id),
                    ),
                )

            failed_experiment = experiment.model_copy(
                update={
                    "status": ExperimentStatus.FAILED,
                    "completed_at": failed_at,
                }
            )

            connection.execute(
                """
                UPDATE experiments
                SET payload_json = ?
                WHERE id = ?
                """,
                (
                    failed_experiment.model_dump_json(),
                    str(failed_experiment.id),
                ),
            )

            sequence_row = connection.execute(
                """
                SELECT COALESCE(MAX(sequence), 0) AS last_sequence
                FROM events
                WHERE experiment_id = ?
                """,
                (str(experiment_id),),
            ).fetchone()

            sequence = int(sequence_row["last_sequence"])

            def append_event(
                event_type: ExperimentEventType,
                data: dict[str, object],
            ) -> None:
                nonlocal sequence

                sequence += 1

                event = ExperimentEvent(
                    sequence=sequence,
                    experiment_id=experiment_id,
                    type=event_type,
                    data=data,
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

                notifications.append(
                    EventNotification(
                        experiment_id=event.experiment_id,
                        sequence=event.sequence,
                    )
                )

            if active_round is not None:
                append_event(
                    ExperimentEventType.ROUND_FAILED,
                    {
                        "round_id": str(active_round.id),
                        "round_number": active_round.round_number,
                        "status": RoundStatus.FAILED.value,
                        "completed_at": failed_at.isoformat(),
                    },
                )

            append_event(
                ExperimentEventType.EXPERIMENT_FAILED,
                {
                    "status": ExperimentStatus.FAILED.value,
                    "completed_at": failed_at.isoformat(),
                },
            )

        # Durable SQLite state is committed before any ephemeral wake-up.
        # Notification failure must not invalidate committed recovery.
        for notification in notifications:
            try:
                self._coordinator.notify(notification)
            except Exception:
                # SQLite remains authoritative. SSE readers can recover
                # terminal events from durable storage on their next read.
                continue

        return failed_experiment
