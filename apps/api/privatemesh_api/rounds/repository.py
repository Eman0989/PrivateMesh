"""In-memory persistence for federated training rounds."""

from threading import RLock
from typing import Protocol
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


class RoundRepository(Protocol):
    """Persistence contract required by the training-round service."""

    def create_round(
        self,
        training_round: TrainingRound,
    ) -> TrainingRound:
        """Store a new training round."""
        ...

    def get_round(
        self,
        round_id: UUID,
    ) -> TrainingRound | None:
        """Return a round by identifier."""
        ...

    def list_for_experiment(
        self,
        experiment_id: UUID,
    ) -> list[TrainingRound]:
        """Return experiment rounds in numerical order."""
        ...

    def save_round(
        self,
        training_round: TrainingRound,
    ) -> TrainingRound:
        """Insert or replace a round."""
        ...

    def create_update(
        self,
        update: LocalModelUpdate,
    ) -> LocalModelUpdate:
        """Store one client update."""
        ...

    def get_update(
        self,
        round_id: UUID,
        client_id: UUID,
    ) -> LocalModelUpdate | None:
        """Return one participant update."""
        ...

    def list_updates(
        self,
        round_id: UUID,
    ) -> list[LocalModelUpdate]:
        """Return updates ordered by submission time."""
        ...

    def create_aggregate(
        self,
        aggregate: AggregatedModel,
    ) -> AggregatedModel:
        """Store the global model produced by a round."""
        ...

    def get_aggregate(
        self,
        round_id: UUID,
    ) -> AggregatedModel | None:
        """Return the global model for a round."""
        ...


class InMemoryRoundRepository:
    """Thread-safe round, update, and aggregation storage."""

    def __init__(self) -> None:
        self._rounds: dict[UUID, TrainingRound] = {}
        self._updates: dict[
            UUID,
            dict[UUID, LocalModelUpdate],
        ] = {}
        self._aggregates: dict[UUID, AggregatedModel] = {}
        self._lock = RLock()

    def create_round(
        self,
        training_round: TrainingRound,
    ) -> TrainingRound:
        """Store a new training round."""

        with self._lock:
            duplicate = any(
                existing.experiment_id == training_round.experiment_id
                and existing.round_number == training_round.round_number
                for existing in self._rounds.values()
            )

            if duplicate:
                raise DuplicateRoundError(
                    f"The experiment already contains round {training_round.round_number}."
                )

            self._rounds[training_round.id] = training_round
            self._updates[training_round.id] = {}

            return training_round

    def get_round(
        self,
        round_id: UUID,
    ) -> TrainingRound | None:
        """Return a round by identifier."""

        with self._lock:
            return self._rounds.get(round_id)

    def list_for_experiment(
        self,
        experiment_id: UUID,
    ) -> list[TrainingRound]:
        """Return experiment rounds in numerical order."""

        with self._lock:
            rounds = [
                training_round
                for training_round in self._rounds.values()
                if training_round.experiment_id == experiment_id
            ]

            return sorted(
                rounds,
                key=lambda item: item.round_number,
            )

    def save_round(
        self,
        training_round: TrainingRound,
    ) -> TrainingRound:
        """Insert or replace a round."""

        with self._lock:
            self._rounds[training_round.id] = training_round
            self._updates.setdefault(training_round.id, {})

            return training_round

    def create_update(
        self,
        update: LocalModelUpdate,
    ) -> LocalModelUpdate:
        """Store one client update."""

        with self._lock:
            round_updates = self._updates.setdefault(
                update.round_id,
                {},
            )

            if update.client_id in round_updates:
                raise DuplicateUpdateError(
                    f"Client {update.client_id} has already "
                    f"submitted an update for round {update.round_id}."
                )

            round_updates[update.client_id] = update

            return update

    def get_update(
        self,
        round_id: UUID,
        client_id: UUID,
    ) -> LocalModelUpdate | None:
        """Return one participant update."""

        with self._lock:
            return self._updates.get(
                round_id,
                {},
            ).get(client_id)

    def list_updates(
        self,
        round_id: UUID,
    ) -> list[LocalModelUpdate]:
        """Return updates ordered by submission time."""

        with self._lock:
            return sorted(
                self._updates.get(round_id, {}).values(),
                key=lambda update: update.submitted_at,
            )

    def create_aggregate(
        self,
        aggregate: AggregatedModel,
    ) -> AggregatedModel:
        """Store the global model produced by a round."""

        with self._lock:
            if aggregate.round_id in self._aggregates:
                raise DuplicateAggregationError(
                    f"Round {aggregate.round_id} has already been aggregated."
                )

            self._aggregates[aggregate.round_id] = aggregate

            return aggregate

    def get_aggregate(
        self,
        round_id: UUID,
    ) -> AggregatedModel | None:
        """Return the global model for a round."""

        with self._lock:
            return self._aggregates.get(round_id)

    def clear(self) -> None:
        """Remove all round state."""

        with self._lock:
            self._rounds.clear()
            self._updates.clear()
            self._aggregates.clear()
