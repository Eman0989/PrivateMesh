import type { AggregatedModel } from "../api/privateMeshClient";

import {
  calculateParameterDivergence,
  type ParameterDivergence,
} from "../simulation/attackDefenseComparison";

import type {
  PersistedExperimentReplay,
  PersistedReplayRound,
} from "./persistedExperimentReplay";

export interface PersistedMetricComparison {
  left: number | null;
  right: number | null;
  delta: number | null;
}

export interface PersistedRoundComparison {
  roundNumber: number;
  left: PersistedReplayRound | null;
  right: PersistedReplayRound | null;
  accuracy: PersistedMetricComparison;
  loss: PersistedMetricComparison;
  parameterDivergence: ParameterDivergence | null;
}

export interface PersistedFinalComparison {
  left: AggregatedModel;
  right: AggregatedModel;
  accuracy: PersistedMetricComparison;
  loss: PersistedMetricComparison;
  parameterDivergence: ParameterDivergence;
}

export interface PersistedExperimentComparison {
  left: PersistedExperimentReplay;
  right: PersistedExperimentReplay;
  rounds: PersistedRoundComparison[];
  final: PersistedFinalComparison;
}

type CompletedReplayRound = PersistedReplayRound & {
  aggregate: AggregatedModel;
};

function compareMetric(
  left: number | null,
  right: number | null,
): PersistedMetricComparison {
  return {
    left,
    right,
    delta: left === null || right === null ? null : right - left,
  };
}

function completedRounds(
  replay: PersistedExperimentReplay,
): CompletedReplayRound[] {
  return replay.rounds.filter(
    (replayRound): replayRound is CompletedReplayRound =>
      replayRound.aggregate !== null,
  );
}

function finalCompletedRound(
  replay: PersistedExperimentReplay,
): CompletedReplayRound {
  const completed = completedRounds(replay);

  const finalRound = completed[completed.length - 1];

  if (!finalRound) {
    throw new Error(
      `Experiment ${replay.experiment.id} has no completed aggregate to compare.`,
    );
  }

  return finalRound;
}

function validateCompatibility(
  left: PersistedExperimentReplay,
  right: PersistedExperimentReplay,
): void {
  if (left.experiment.id === right.experiment.id) {
    throw new Error("Persisted comparison requires two different experiments.");
  }

  if (left.experiment.model_type !== right.experiment.model_type) {
    throw new Error("Compared experiments must use the same model type.");
  }

  if (left.experiment.dataset_type !== right.experiment.dataset_type) {
    throw new Error("Compared experiments must use the same dataset type.");
  }
}

function findRound(
  replay: PersistedExperimentReplay,
  roundNumber: number,
): PersistedReplayRound | null {
  return (
    replay.rounds.find(({ round }) => round.round_number === roundNumber) ??
    null
  );
}

export function comparePersistedExperimentReplays(
  left: PersistedExperimentReplay,
  right: PersistedExperimentReplay,
): PersistedExperimentComparison {
  validateCompatibility(left, right);

  const leftFinal = finalCompletedRound(left);

  const rightFinal = finalCompletedRound(right);

  const roundNumbers = Array.from(
    new Set([
      ...left.rounds.map(({ round }) => round.round_number),
      ...right.rounds.map(({ round }) => round.round_number),
    ]),
  ).sort((leftRound, rightRound) => leftRound - rightRound);

  const rounds = roundNumbers.map((roundNumber): PersistedRoundComparison => {
    const leftRound = findRound(left, roundNumber);

    const rightRound = findRound(right, roundNumber);

    const leftAggregate = leftRound?.aggregate ?? null;

    const rightAggregate = rightRound?.aggregate ?? null;

    return {
      roundNumber,
      left: leftRound,
      right: rightRound,

      accuracy: compareMetric(
        leftAggregate?.weighted_training_accuracy ?? null,
        rightAggregate?.weighted_training_accuracy ?? null,
      ),

      loss: compareMetric(
        leftAggregate?.weighted_training_loss ?? null,
        rightAggregate?.weighted_training_loss ?? null,
      ),

      parameterDivergence:
        leftAggregate && rightAggregate
          ? calculateParameterDivergence(leftAggregate, rightAggregate)
          : null,
    };
  });

  return {
    left,
    right,
    rounds,

    final: {
      left: leftFinal.aggregate,
      right: rightFinal.aggregate,

      accuracy: compareMetric(
        leftFinal.aggregate.weighted_training_accuracy,
        rightFinal.aggregate.weighted_training_accuracy,
      ),

      loss: compareMetric(
        leftFinal.aggregate.weighted_training_loss,
        rightFinal.aggregate.weighted_training_loss,
      ),

      parameterDivergence: calculateParameterDivergence(
        leftFinal.aggregate,
        rightFinal.aggregate,
      ),
    },
  };
}
