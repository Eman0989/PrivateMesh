import { describe, expect, it } from "vitest";

import type {
  AggregatedModel,
  Experiment,
  TrainingRound,
} from "../api/privateMeshClient";

import { comparePersistedExperimentReplays } from "./persistedExperimentComparison";

import type {
  PersistedExperimentReplay,
  PersistedReplayRound,
} from "./persistedExperimentReplay";

function makeExperiment(
  id: string,
  overrides: Partial<Experiment> = {},
): Experiment {
  return {
    id,
    name: `Experiment ${id}`,
    description: "Comparison fixture",
    rounds: 3,
    minimum_clients: 3,
    local_epochs: 1,
    learning_rate: 0.01,
    aggregation_strategy: "fedavg",
    model_type: "logistic_regression",
    dataset_type: "synthetic_fraud",
    differential_privacy_enabled: false,
    clipping_norm: 1,
    noise_multiplier: 0,
    delta: 0.00001,
    secure_aggregation_enabled: false,
    secure_aggregation_mask_scale: 0.01,
    status: "completed",
    created_at: "2026-08-11T08:00:00Z",
    started_at: "2026-08-11T08:01:00Z",
    completed_at: "2026-08-11T08:10:00Z",
    ...overrides,
  };
}

function makeRound(
  experimentId: string,
  roundNumber: number,
  status: TrainingRound["status"] = "completed",
): TrainingRound {
  return {
    id: `${experimentId}-round-${roundNumber}`,
    experiment_id: experimentId,
    round_number: roundNumber,
    participant_client_ids: ["client-1", "client-2", "client-3"],
    expected_updates: 3,
    received_updates: status === "completed" ? 3 : 1,
    model_dimension: 2,
    status,
    created_at: `2026-08-11T08:0${roundNumber}:00Z`,
    completed_at:
      status === "completed" ? `2026-08-11T08:1${roundNumber}:00Z` : null,
  };
}

function makeAggregate(
  experimentId: string,
  roundNumber: number,
  options: {
    strategy?: string;
    accuracy?: number | null;
    loss?: number | null;
    weights?: number[];
    bias?: number;
  } = {},
): AggregatedModel {
  return {
    id: `${experimentId}-aggregate-${roundNumber}`,
    experiment_id: experimentId,
    round_id: `${experimentId}-round-${roundNumber}`,
    round_number: roundNumber,
    strategy: options.strategy ?? "fedavg",
    total_sample_count: 300,
    contributor_count: 3,
    weights: options.weights ?? [roundNumber * 0.1, roundNumber * 0.2],
    bias: options.bias ?? roundNumber * 0.05,
    weighted_training_loss: options.loss ?? 0.5 - roundNumber * 0.05,
    weighted_training_accuracy: options.accuracy ?? 0.7 + roundNumber * 0.05,
    aggregated_at: `2026-08-11T08:1${roundNumber}:00Z`,
  };
}

function makeReplayRound(
  experimentId: string,
  roundNumber: number,
  aggregate: AggregatedModel | null,
  status: TrainingRound["status"] = aggregate === null
    ? "collecting_updates"
    : "completed",
): PersistedReplayRound {
  return {
    round: makeRound(experimentId, roundNumber, status),
    aggregate,
  };
}

function makeReplay(
  experiment: Experiment,
  rounds: PersistedReplayRound[],
): PersistedExperimentReplay {
  return {
    experiment,
    rounds,
  };
}

describe("comparePersistedExperimentReplays", () => {
  it("compares persisted final metrics and model parameters", () => {
    const leftExperiment = makeExperiment("left");

    const rightExperiment = makeExperiment("right", {
      aggregation_strategy: "coordinate_median",
    });

    const left = makeReplay(leftExperiment, [
      makeReplayRound(
        "left",
        1,
        makeAggregate("left", 1, {
          accuracy: 0.75,
          loss: 0.4,
          weights: [1, 2],
          bias: 0.5,
        }),
      ),
      makeReplayRound(
        "left",
        2,
        makeAggregate("left", 2, {
          accuracy: 0.8,
          loss: 0.3,
          weights: [2, 3],
          bias: 1,
        }),
      ),
    ]);

    const right = makeReplay(rightExperiment, [
      makeReplayRound(
        "right",
        1,
        makeAggregate("right", 1, {
          strategy: "coordinate_median",
          accuracy: 0.78,
          loss: 0.35,
          weights: [1.5, 2],
          bias: 0.5,
        }),
      ),
      makeReplayRound(
        "right",
        2,
        makeAggregate("right", 2, {
          strategy: "coordinate_median",
          accuracy: 0.86,
          loss: 0.24,
          weights: [3, 3],
          bias: 1,
        }),
      ),
    ]);

    const comparison = comparePersistedExperimentReplays(left, right);

    expect(comparison.final.accuracy).toEqual({
      left: 0.8,
      right: 0.86,
      delta: expect.closeTo(0.06, 10),
    });

    expect(comparison.final.loss).toEqual({
      left: 0.3,
      right: 0.24,
      delta: expect.closeTo(-0.06, 10),
    });

    expect(comparison.final.parameterDivergence.l2Distance).toBeCloseTo(1);

    expect(comparison.rounds.map(({ roundNumber }) => roundNumber)).toEqual([
      1, 2,
    ]);

    expect(comparison.rounds[0].accuracy.delta).toBeCloseTo(0.03);
  });

  it("preserves missing and incomplete rounds without fabricating metrics", () => {
    const leftExperiment = makeExperiment("left");

    const rightExperiment = makeExperiment("right");

    const left = makeReplay(leftExperiment, [
      makeReplayRound("left", 1, makeAggregate("left", 1)),
      makeReplayRound("left", 2, null),
    ]);

    const right = makeReplay(rightExperiment, [
      makeReplayRound("right", 1, makeAggregate("right", 1)),
      makeReplayRound("right", 3, makeAggregate("right", 3)),
    ]);

    const comparison = comparePersistedExperimentReplays(left, right);

    expect(comparison.rounds.map(({ roundNumber }) => roundNumber)).toEqual([
      1, 2, 3,
    ]);

    const secondRound = comparison.rounds[1];

    expect(secondRound.left?.aggregate).toBeNull();

    expect(secondRound.right).toBeNull();

    expect(secondRound.accuracy).toEqual({
      left: null,
      right: null,
      delta: null,
    });

    expect(secondRound.parameterDivergence).toBeNull();

    const thirdRound = comparison.rounds[2];

    expect(thirdRound.left).toBeNull();

    expect(thirdRound.right?.aggregate).not.toBeNull();

    expect(thirdRound.loss.delta).toBeNull();
  });

  it("rejects comparing an experiment with itself", () => {
    const experiment = makeExperiment("same");

    const replay = makeReplay(experiment, [
      makeReplayRound("same", 1, makeAggregate("same", 1)),
    ]);

    expect(() => comparePersistedExperimentReplays(replay, replay)).toThrow(
      "requires two different experiments",
    );
  });

  it("rejects incompatible model types", () => {
    const left = makeReplay(makeExperiment("left"), [
      makeReplayRound("left", 1, makeAggregate("left", 1)),
    ]);

    const right = makeReplay(
      makeExperiment("right", {
        model_type: "different_model" as unknown as Experiment["model_type"],
      }),
      [makeReplayRound("right", 1, makeAggregate("right", 1))],
    );

    expect(() => comparePersistedExperimentReplays(left, right)).toThrow(
      "same model type",
    );
  });

  it("rejects incompatible dataset types", () => {
    const left = makeReplay(makeExperiment("left"), [
      makeReplayRound("left", 1, makeAggregate("left", 1)),
    ]);

    const right = makeReplay(
      makeExperiment("right", {
        dataset_type:
          "different_dataset" as unknown as Experiment["dataset_type"],
      }),
      [makeReplayRound("right", 1, makeAggregate("right", 1))],
    );

    expect(() => comparePersistedExperimentReplays(left, right)).toThrow(
      "same dataset type",
    );
  });

  it("rejects an experiment with no completed aggregate", () => {
    const left = makeReplay(makeExperiment("left"), [
      makeReplayRound("left", 1, null),
    ]);

    const right = makeReplay(makeExperiment("right"), [
      makeReplayRound("right", 1, makeAggregate("right", 1)),
    ]);

    expect(() => comparePersistedExperimentReplays(left, right)).toThrow(
      "has no completed aggregate to compare",
    );
  });
});
