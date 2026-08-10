"""Application service for federated training rounds."""

from uuid import UUID

from privatemesh_api.clients.models import ClientStatus
from privatemesh_api.clients.service import ClientService
from privatemesh_api.events.models import ExperimentEventType
from privatemesh_api.events.service import EventService
from privatemesh_api.experiments.models import ExperimentStatus
from privatemesh_api.experiments.service import ExperimentService
from privatemesh_api.rounds.errors import (
    DuplicateUpdateError,
    InsufficientReadyClientsError,
    ModelDimensionError,
    RoundNotFoundError,
    RoundParticipantError,
    RoundStateError,
    SampleCountError,
)
from privatemesh_api.rounds.models import (
    LocalModelUpdate,
    LocalModelUpdateCreate,
    PublicModelUpdate,
    RoundStatus,
    SecureUpdateMetadata,
    TrainingRound,
    UpdateSubmissionResult,
)
from privatemesh_api.rounds.repository import InMemoryRoundRepository


class RoundService:
    """Coordinate training-round creation and local update submission."""

    def __init__(
        self,
        repository: InMemoryRoundRepository,
        experiment_service: ExperimentService,
        client_service: ClientService,
        event_service: EventService | None = None,
    ) -> None:
        self._repository = repository
        self._experiment_service = experiment_service
        self._client_service = client_service
        self._event_service = event_service

    def start_round(self, experiment_id: UUID) -> TrainingRound:
        """Start the next round using all currently ready clients."""

        experiment = self._experiment_service.get(experiment_id)

        if experiment.status not in {
            ExperimentStatus.WAITING_FOR_CLIENTS,
            ExperimentStatus.RUNNING,
        }:
            raise RoundStateError(
                "Training rounds require an experiment that is "
                "waiting for clients or already running."
            )

        existing_rounds = self._repository.list_for_experiment(experiment_id)

        active_statuses = {
            RoundStatus.COLLECTING_UPDATES,
            RoundStatus.READY_TO_AGGREGATE,
            RoundStatus.AGGREGATING,
        }

        if any(training_round.status in active_statuses for training_round in existing_rounds):
            raise RoundStateError("The experiment already has an active training round.")

        ready_clients = [
            client
            for client in self._client_service.list_for_experiment(experiment_id)
            if client.status == ClientStatus.READY
        ]

        if len(ready_clients) < experiment.minimum_clients:
            raise InsufficientReadyClientsError(
                f"At least {experiment.minimum_clients} ready clients "
                f"are required; found {len(ready_clients)}."
            )

        feature_counts = {client.feature_count for client in ready_clients}

        if len(feature_counts) != 1:
            raise ModelDimensionError("All participating clients must use the same feature count.")

        round_number = (
            max(
                (training_round.round_number for training_round in existing_rounds),
                default=0,
            )
            + 1
        )

        if round_number > experiment.rounds:
            raise RoundStateError(
                "The experiment has already reached its configured number of rounds."
            )

        model_dimension = feature_counts.pop()

        training_round = TrainingRound.create(
            experiment_id=experiment_id,
            round_number=round_number,
            participant_client_ids=[client.id for client in ready_clients],
            model_dimension=model_dimension,
        )

        self._repository.create_round(training_round)

        if self._event_service is not None:
            self._event_service.publish(
                experiment_id,
                ExperimentEventType.ROUND_STARTED,
                {
                    "round_id": str(training_round.id),
                    "round_number": training_round.round_number,
                    "expected_updates": training_round.expected_updates,
                    "model_dimension": training_round.model_dimension,
                    "participant_client_ids": [
                        str(client_id) for client_id in (training_round.participant_client_ids)
                    ],
                },
            )

        for client in ready_clients:
            self._client_service.mark_training(
                experiment_id,
                client.id,
            )

            if self._event_service is not None:
                self._event_service.publish(
                    experiment_id,
                    ExperimentEventType.CLIENT_TRAINING,
                    {
                        "round_id": str(training_round.id),
                        "round_number": training_round.round_number,
                        "client_id": str(client.id),
                        "display_name": client.display_name,
                        "organization": client.organization,
                    },
                )

        if experiment.status == ExperimentStatus.WAITING_FOR_CLIENTS:
            self._experiment_service.begin_training(experiment_id)

        return training_round

    def get_round(
        self,
        experiment_id: UUID,
        round_id: UUID,
    ) -> TrainingRound:
        """Return a round belonging to the requested experiment."""

        self._experiment_service.get(experiment_id)

        training_round = self._repository.get_round(round_id)

        if training_round is None or training_round.experiment_id != experiment_id:
            raise RoundNotFoundError(
                f"Round {round_id} was not found in experiment {experiment_id}."
            )

        return training_round

    def list_rounds(
        self,
        experiment_id: UUID,
    ) -> list[TrainingRound]:
        """Return all training rounds for an experiment."""

        self._experiment_service.get(experiment_id)
        return self._repository.list_for_experiment(experiment_id)

    def submit_update(
        self,
        experiment_id: UUID,
        round_id: UUID,
        client_id: UUID,
        payload: LocalModelUpdateCreate,
    ) -> UpdateSubmissionResult:
        """Validate and store one client's local model update."""

        training_round = self.get_round(
            experiment_id,
            round_id,
        )

        if training_round.status != RoundStatus.COLLECTING_UPDATES:
            raise RoundStateError(
                "Model updates are only accepted while a round is collecting updates."
            )

        if client_id not in training_round.participant_client_ids:
            raise RoundParticipantError(
                f"Client {client_id} is not participating in round {round_id}."
            )

        if self._repository.get_update(round_id, client_id) is not None:
            raise DuplicateUpdateError(
                f"Client {client_id} has already submitted an update for round {round_id}."
            )

        client = self._client_service.get(
            experiment_id,
            client_id,
        )

        if client.status != ClientStatus.TRAINING:
            raise RoundStateError("Only clients currently training may submit updates.")

        if len(payload.weights) != training_round.model_dimension:
            raise ModelDimensionError(
                f"Expected {training_round.model_dimension} weights, "
                f"received {len(payload.weights)}."
            )

        if payload.sample_count > client.dataset_size:
            raise SampleCountError(
                "The submitted sample count cannot exceed the client dataset size."
            )

        update = LocalModelUpdate.from_create(
            experiment_id=experiment_id,
            round_id=round_id,
            client_id=client_id,
            payload=payload,
        )

        self._repository.create_update(update)
        self._client_service.mark_submitted(
            experiment_id,
            client_id,
        )

        received_updates = len(self._repository.list_updates(round_id))

        next_status = (
            RoundStatus.READY_TO_AGGREGATE
            if received_updates == training_round.expected_updates
            else RoundStatus.COLLECTING_UPDATES
        )

        updated_round = training_round.model_copy(
            update={
                "received_updates": received_updates,
                "status": next_status,
            }
        )

        self._repository.save_round(updated_round)

        if self._event_service is not None:
            self._event_service.publish(
                experiment_id,
                ExperimentEventType.CLIENT_SUBMITTED,
                {
                    "round_id": str(round_id),
                    "round_number": updated_round.round_number,
                    "client_id": str(client_id),
                    "sample_count": update.sample_count,
                    "received_updates": updated_round.received_updates,
                    "expected_updates": updated_round.expected_updates,
                },
            )

        experiment = self._experiment_service.get(
            experiment_id,
        )

        public_update: PublicModelUpdate = (
            SecureUpdateMetadata.from_update(update)
            if experiment.secure_aggregation_enabled
            else update
        )

        return UpdateSubmissionResult(
            update=public_update,
            training_round=updated_round,
        )

    def list_updates(
        self,
        experiment_id: UUID,
        round_id: UUID,
    ) -> list[PublicModelUpdate]:
        """Return public update views for a training round."""

        self.get_round(experiment_id, round_id)

        updates = self._repository.list_updates(
            round_id,
        )

        experiment = self._experiment_service.get(
            experiment_id,
        )

        if not experiment.secure_aggregation_enabled:
            return updates

        return [SecureUpdateMetadata.from_update(update) for update in updates]

    def aggregate_round(
        self,
        experiment_id: UUID,
        round_id: UUID,
    ):
        """Aggregate updates using the experiment strategy."""

        from datetime import UTC, datetime

        from privatemesh_api.rounds.aggregation import aggregate_updates
        from privatemesh_api.rounds.models import AggregatedModel

        training_round = self.get_round(
            experiment_id,
            round_id,
        )

        if training_round.status != RoundStatus.READY_TO_AGGREGATE:
            raise RoundStateError(
                "A round must be ready to aggregate before the global model can be produced."
            )

        updates = self._repository.list_updates(round_id)

        if len(updates) != training_round.expected_updates:
            raise RoundStateError("The round does not contain all expected updates.")

        aggregating_round = training_round.model_copy(
            update={
                "status": RoundStatus.AGGREGATING,
            }
        )

        self._repository.save_round(aggregating_round)

        if self._event_service is not None:
            self._event_service.publish(
                experiment_id,
                ExperimentEventType.AGGREGATION_STARTED,
                {
                    "round_id": str(round_id),
                    "round_number": training_round.round_number,
                },
            )

        experiment = self._experiment_service.get(experiment_id)

        result = aggregate_updates(
            updates,
            experiment.aggregation_strategy,
        )

        aggregate = AggregatedModel(
            experiment_id=experiment_id,
            round_id=round_id,
            round_number=training_round.round_number,
            strategy=experiment.aggregation_strategy.value,
            total_sample_count=result.total_sample_count,
            contributor_count=len(updates),
            weights=result.weights,
            bias=result.bias,
            weighted_training_loss=result.weighted_training_loss,
            weighted_training_accuracy=(result.weighted_training_accuracy),
        )

        self._repository.create_aggregate(aggregate)

        completed_round = aggregating_round.model_copy(
            update={
                "status": RoundStatus.COMPLETED,
                "completed_at": datetime.now(UTC),
            }
        )

        self._repository.save_round(completed_round)

        if self._event_service is not None:
            self._event_service.publish(
                experiment_id,
                ExperimentEventType.ROUND_COMPLETED,
                {
                    "round_id": str(round_id),
                    "round_number": training_round.round_number,
                    "strategy": experiment.aggregation_strategy.value,
                    "contributor_count": aggregate.contributor_count,
                    "total_sample_count": aggregate.total_sample_count,
                    "weighted_training_loss": (aggregate.weighted_training_loss),
                    "weighted_training_accuracy": (aggregate.weighted_training_accuracy),
                },
            )

        if training_round.round_number >= experiment.rounds:
            self._experiment_service.complete_training(experiment_id)
        else:
            for client_id in training_round.participant_client_ids:
                self._client_service.prepare_next_round(
                    experiment_id,
                    client_id,
                )

        return aggregate

    def get_aggregate(
        self,
        experiment_id: UUID,
        round_id: UUID,
    ):
        """Return the global model generated by a round."""

        from privatemesh_api.rounds.errors import (
            AggregationNotFoundError,
        )

        self.get_round(experiment_id, round_id)

        aggregate = self._repository.get_aggregate(round_id)

        if aggregate is None:
            raise AggregationNotFoundError(f"Round {round_id} has not been aggregated.")

        return aggregate
