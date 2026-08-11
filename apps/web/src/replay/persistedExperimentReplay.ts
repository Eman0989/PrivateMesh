import type {
  AggregatedModel,
  Experiment,
  PrivateMeshClient,
  TrainingRound,
} from "../api/privateMeshClient";

export type PersistedReplayClient = Pick<
  PrivateMeshClient,
  "getExperiment" | "listRounds" | "getAggregate"
>;

export interface PersistedReplayRound {
  round: TrainingRound;
  aggregate: AggregatedModel | null;
}

export interface PersistedExperimentReplay {
  experiment: Experiment;
  rounds: PersistedReplayRound[];
}

function validateRound(experiment: Experiment, round: TrainingRound): void {
  if (round.experiment_id !== experiment.id) {
    throw new Error(
      `Persisted round ${round.id} does not belong to experiment ${experiment.id}.`,
    );
  }
}

function validateAggregate(
  experiment: Experiment,
  round: TrainingRound,
  aggregate: AggregatedModel,
): void {
  if (aggregate.experiment_id !== experiment.id) {
    throw new Error(
      `Aggregate for round ${round.id} belongs to a different experiment.`,
    );
  }

  if (aggregate.round_id !== round.id) {
    throw new Error(
      `Aggregate round id does not match persisted round ${round.id}.`,
    );
  }

  if (aggregate.round_number !== round.round_number) {
    throw new Error(
      `Aggregate round number does not match persisted round ${round.round_number}.`,
    );
  }

  if (aggregate.strategy !== experiment.aggregation_strategy) {
    throw new Error(
      `Aggregate strategy ${aggregate.strategy} does not match experiment strategy ${experiment.aggregation_strategy}.`,
    );
  }
}

export async function loadPersistedExperimentReplay(
  api: PersistedReplayClient,
  experimentId: string,
): Promise<PersistedExperimentReplay> {
  const [experiment, persistedRounds] = await Promise.all([
    api.getExperiment(experimentId),
    api.listRounds(experimentId),
  ]);

  const rounds = [...persistedRounds].sort(
    (left, right) => left.round_number - right.round_number,
  );

  const seenRoundNumbers = new Set<number>();

  for (const round of rounds) {
    validateRound(experiment, round);

    if (seenRoundNumbers.has(round.round_number)) {
      throw new Error(
        `Experiment ${experiment.id} contains duplicate round number ${round.round_number}.`,
      );
    }

    seenRoundNumbers.add(round.round_number);
  }

  const replayRounds = await Promise.all(
    rounds.map(async (round): Promise<PersistedReplayRound> => {
      if (round.status !== "completed") {
        return {
          round,
          aggregate: null,
        };
      }

      const aggregate = await api.getAggregate(experiment.id, round.id);

      validateAggregate(experiment, round, aggregate);

      return {
        round,
        aggregate,
      };
    }),
  );

  return {
    experiment,
    rounds: replayRounds,
  };
}
