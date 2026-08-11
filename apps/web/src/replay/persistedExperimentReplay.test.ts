import { describe, expect, it, vi } from "vitest";

import type {
  AggregatedModel,
  Experiment,
  TrainingRound,
} from "../api/privateMeshClient";

import {
  loadPersistedExperimentReplay,
  type PersistedReplayClient,
} from "./persistedExperimentReplay";

function makeExperiment(): Experiment {
  return {
    id: "experiment-1",
    name: "Persisted federation",
    description: "Replay fixture",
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
    status: "running",
    created_at: "2026-08-11T08:00:00Z",
    started_at: "2026-08-11T08:01:00Z",
    completed_at: null,
  };
}

function makeRound(
  roundNumber: number,
  status: TrainingRound["status"],
): TrainingRound {
  return {
    id: `round-${roundNumber}`,
    experiment_id: "experiment-1",
    round_number: roundNumber,
    participant_client_ids: ["client-1", "client-2", "client-3"],
    expected_updates: 3,
    received_updates: status === "completed" ? 3 : 1,
    model_dimension: 12,
    status,
    created_at: `2026-08-11T08:0${roundNumber}:00Z`,
    completed_at:
      status === "completed" ? `2026-08-11T08:1${roundNumber}:00Z` : null,
  };
}

function makeAggregate(roundNumber: number): AggregatedModel {
  return {
    id: `aggregate-${roundNumber}`,
    experiment_id: "experiment-1",
    round_id: `round-${roundNumber}`,
    round_number: roundNumber,
    strategy: "fedavg",
    total_sample_count: 192,
    contributor_count: 3,
    weights: Array.from(
      { length: 12 },
      (_, index) => roundNumber * 0.1 + index * 0.001,
    ),
    bias: -0.1 * roundNumber,
    weighted_training_loss: 0.5 - roundNumber * 0.05,
    weighted_training_accuracy: 0.7 + roundNumber * 0.05,
    aggregated_at: `2026-08-11T08:1${roundNumber}:00Z`,
  };
}

describe("loadPersistedExperimentReplay", () => {
  it("reconstructs persisted rounds in chronological order", async () => {
    const experiment = makeExperiment();

    const getExperiment = vi.fn(async () => experiment);

    const listRounds = vi.fn(async () => [
      makeRound(3, "collecting_updates"),
      makeRound(2, "completed"),
      makeRound(1, "completed"),
    ]);

    const getAggregate = vi.fn(
      async (_experimentId: string, roundId: string) => {
        const roundNumber = Number(roundId.replace("round-", ""));

        return makeAggregate(roundNumber);
      },
    );

    const api: PersistedReplayClient = {
      getExperiment,
      listRounds,
      getAggregate,
    };

    const replay = await loadPersistedExperimentReplay(api, experiment.id);

    expect(replay.experiment).toEqual(experiment);

    expect(replay.rounds.map(({ round }) => round.round_number)).toEqual([
      1, 2, 3,
    ]);

    expect(replay.rounds[0].aggregate?.weighted_training_accuracy).toBeCloseTo(
      0.75,
    );

    expect(replay.rounds[1].aggregate?.weighted_training_accuracy).toBeCloseTo(
      0.8,
    );

    expect(replay.rounds[2].aggregate).toBeNull();

    expect(getAggregate).toHaveBeenCalledTimes(2);

    expect(getAggregate).toHaveBeenNthCalledWith(1, "experiment-1", "round-1");

    expect(getAggregate).toHaveBeenNthCalledWith(2, "experiment-1", "round-2");
  });

  it("reconstructs a failed experiment with its completed rounds", async () => {
    const experiment = {
      ...makeExperiment(),
      status: "failed" as const,
      completed_at: "2026-08-11T08:20:00Z",
    };

    const completedRound = makeRound(1, "completed");

    const failedRound = {
      ...makeRound(2, "failed"),
      received_updates: 2,
      completed_at: "2026-08-11T08:20:00Z",
    };

    const getAggregate = vi.fn(
      async (_experimentId: string, roundId: string) => {
        const roundNumber = Number(roundId.replace("round-", ""));

        return makeAggregate(roundNumber);
      },
    );

    const api: PersistedReplayClient = {
      getExperiment: vi.fn(async () => experiment),
      listRounds: vi.fn(async () => [
        failedRound,
        completedRound,
      ]),
      getAggregate,
    };

    const replay = await loadPersistedExperimentReplay(
      api,
      experiment.id,
    );

    expect(replay.experiment.status).toBe("failed");

    expect(replay.rounds).toHaveLength(2);

    expect(replay.rounds[0].aggregate).toEqual(
      makeAggregate(1),
    );

    expect(replay.rounds[1].round.status).toBe("failed");

    expect(replay.rounds[1].aggregate).toBeNull();

    expect(getAggregate).toHaveBeenCalledOnce();

    expect(getAggregate).toHaveBeenCalledWith(
      "experiment-1",
      "round-1",
    );
  });

  it("rejects a round belonging to another experiment", async () => {
    const experiment = makeExperiment();

    const foreignRound = {
      ...makeRound(1, "completed"),
      experiment_id: "experiment-other",
    };

    const api: PersistedReplayClient = {
      getExperiment: vi.fn(async () => experiment),
      listRounds: vi.fn(async () => [foreignRound]),
      getAggregate: vi.fn(),
    };

    await expect(
      loadPersistedExperimentReplay(api, experiment.id),
    ).rejects.toThrow("does not belong to experiment");

    expect(api.getAggregate).not.toHaveBeenCalled();
  });

  it("rejects an aggregate that does not match its round", async () => {
    const experiment = makeExperiment();

    const round = makeRound(1, "completed");

    const mismatchedAggregate = {
      ...makeAggregate(1),
      round_id: "round-other",
    };

    const api: PersistedReplayClient = {
      getExperiment: vi.fn(async () => experiment),
      listRounds: vi.fn(async () => [round]),
      getAggregate: vi.fn(async () => mismatchedAggregate),
    };

    await expect(
      loadPersistedExperimentReplay(api, experiment.id),
    ).rejects.toThrow("Aggregate round id does not match");
  });

  it("rejects duplicate persisted round numbers", async () => {
    const experiment = makeExperiment();

    const first = makeRound(1, "completed");

    const duplicate = {
      ...makeRound(1, "completed"),
      id: "round-duplicate",
    };

    const api: PersistedReplayClient = {
      getExperiment: vi.fn(async () => experiment),
      listRounds: vi.fn(async () => [first, duplicate]),
      getAggregate: vi.fn(),
    };

    await expect(
      loadPersistedExperimentReplay(api, experiment.id),
    ).rejects.toThrow("duplicate round number 1");

    expect(api.getAggregate).not.toHaveBeenCalled();
  });
});
