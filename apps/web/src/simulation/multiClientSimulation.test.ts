import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  AggregatedModel,
  ClientReadiness,
  Experiment,
  FederatedClient,
  PrivateMeshClient,
  RegisterClientInput,
  TrainingRound,
} from "../api/privateMeshClient";

import { BrowserFederationParticipant } from "../federation/browserParticipant";

import type { ExecuteRoundResult } from "../federation/browserParticipant";

import {
  runMultiClientSimulation,
  type FederationProgressEvent,
} from "./multiClientSimulation";

function makeExperiment(status: Experiment["status"]): Experiment {
  return {
    id: "experiment-1",
    name: "Four-bank fraud federation",
    description: "Multi-client browser federation simulation",
    rounds: 2,
    minimum_clients: 4,
    local_epochs: 1,
    learning_rate: 0.01,
    aggregation_strategy: "fedavg",
    model_type: "logistic_regression",
    dataset_type: "synthetic_fraud",
    differential_privacy_enabled: false,
    clipping_norm: 1.0,
    noise_multiplier: 0.8,
    delta: 1e-5,
    secure_aggregation_enabled: false,
    secure_aggregation_mask_scale: 1,
    status,
    created_at: "2026-08-07T10:00:00Z",
    started_at: status === "draft" ? null : "2026-08-07T10:01:00Z",
    completed_at: status === "completed" ? "2026-08-07T10:05:00Z" : null,
  };
}

function makeRound(roundNumber: number, clientIds: string[]): TrainingRound {
  return {
    id: `round-${roundNumber}`,
    experiment_id: "experiment-1",
    round_number: roundNumber,
    participant_client_ids: clientIds,
    expected_updates: clientIds.length,
    received_updates: 0,
    model_dimension: 12,
    status: "collecting_updates",
    created_at: "2026-08-07T10:02:00Z",
    completed_at: null,
  };
}

function makeAggregate(roundNumber: number): AggregatedModel {
  return {
    id: `aggregate-${roundNumber}`,
    experiment_id: "experiment-1",
    round_id: `round-${roundNumber}`,
    round_number: roundNumber,
    strategy: "fedavg",
    total_sample_count: 128,
    contributor_count: 4,
    weights: Array.from({ length: 12 }, () => 0.05 * roundNumber),
    bias: 0.01 * roundNumber,
    weighted_training_loss: 0.5 - roundNumber * 0.05,
    weighted_training_accuracy: 0.7 + roundNumber * 0.05,
    aggregated_at: "2026-08-07T10:04:00Z",
  };
}

describe("multi-client simulation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("runs four banks through multiple FedAvg rounds", async () => {
    const registered: FederatedClient[] = [];

    let roundNumber = 0;

    const createExperiment = vi.fn(async () => makeExperiment("draft"));

    const startExperiment = vi.fn(async () =>
      makeExperiment("waiting_for_clients"),
    );

    const registerClient = vi.fn(
      async (experimentId: string, input: RegisterClientInput) => {
        const client: FederatedClient = {
          id: `client-${registered.length + 1}`,
          experiment_id: experimentId,
          client_key: input.client_key,
          display_name: input.display_name,
          organization: input.organization,
          device_type: input.device_type ?? "browser",
          dataset_size: input.dataset_size,
          feature_count: input.feature_count,
          status: "connected",
          connected_at: "2026-08-07T10:01:00Z",
          ready_at: null,
          last_seen_at: "2026-08-07T10:01:00Z",
        };

        registered.push(client);

        return client;
      },
    );

    const markReady = vi.fn(async (_experimentId: string, clientId: string) => {
      const client = registered.find(({ id }) => id === clientId);

      if (!client) {
        throw new Error("Unknown test client.");
      }

      return {
        ...client,
        status: "ready" as const,
        ready_at: "2026-08-07T10:01:30Z",
      };
    });

    const readiness: ClientReadiness = {
      experiment_id: "experiment-1",
      total_clients: 4,
      connected_clients: 0,
      ready_clients: 4,
      minimum_clients: 4,
      minimum_reached: true,
    };

    const getReadiness = vi.fn(async () => readiness);

    const startRound = vi.fn(async () => {
      roundNumber += 1;

      return makeRound(
        roundNumber,
        registered.map(({ id }) => id),
      );
    });

    const aggregateRound = vi.fn(
      async (_experimentId: string, roundId: string) => {
        const number = Number(roundId.replace("round-", ""));

        return makeAggregate(number);
      },
    );

    const getExperiment = vi.fn(async () => makeExperiment("completed"));

    const api = {
      createExperiment,
      startExperiment,
      registerClient,
      markReady,
      getReadiness,
      startRound,
      aggregateRound,
      getExperiment,
    } as unknown as PrivateMeshClient;

    const fakeExecution: ExecuteRoundResult = {
      round: makeRound(1, ["client-1", "client-2", "client-3", "client-4"]),

      previousGlobalModel: null,
      privacyDiagnostics: null,

      submission: {
        update: {
          id: "update-1",
          experiment_id: "experiment-1",
          round_id: "round-1",
          client_id: "client-1",
          sample_count: 32,
          weights: Array.from(
            {
              length: 12,
            },
            () => 0.1,
          ),
          bias: 0.01,
          training_loss: 0.4,
          training_accuracy: 0.8,
          submitted_at: "2026-08-07T10:03:00Z",
        },
        training_round: {
          ...makeRound(1, ["client-1", "client-2", "client-3", "client-4"]),
          received_updates: 4,
          status: "ready_to_aggregate",
        },
      },
    };

    const executeRound = vi
      .spyOn(BrowserFederationParticipant.prototype, "executeRound")
      .mockResolvedValue(fakeExecution);

    const progressEvents: FederationProgressEvent[] = [];

    const result = await runMultiClientSimulation(api, {
      rounds: 2,
      datasetSize: 32,
      localEpochs: 1,
      learningRate: 0.01,
      onProgress: (event) => {
        progressEvents.push(event);
      },
      attack: {
        institution: "nova",
        attack: {
          type: "scale",
          factor: 20,
        },
      },
    });

    expect(createExperiment).toHaveBeenCalledWith(
      expect.objectContaining({
        rounds: 2,
        minimum_clients: 4,
        aggregation_strategy: "fedavg",
      }),
    );

    expect(startExperiment).toHaveBeenCalledOnce();

    expect(registerClient).toHaveBeenCalledTimes(4);

    expect(markReady).toHaveBeenCalledTimes(4);

    expect(startRound).toHaveBeenCalledTimes(2);

    expect(executeRound).toHaveBeenCalledTimes(8);

    for (const [index, call] of executeRound.mock.calls.entries()) {
      const isNova = index % 4 === 3;

      expect(call[1]).toEqual(
        isNova
          ? {
              shuffle: false,
              attackProfile: {
                role: "malicious",
                attack: {
                  type: "scale",
                  factor: 20,
                },
              },
            }
          : {
              shuffle: false,
            },
      );
    }

    expect(aggregateRound).toHaveBeenCalledTimes(2);

    expect(result.clients).toHaveLength(4);

    expect(result.clients.map(({ institution }) => institution)).toEqual([
      "northstar",
      "atlas",
      "meridian",
      "nova",
    ]);

    expect(
      result.clients.find(({ institution }) => institution === "nova"),
    ).toEqual(
      expect.objectContaining({
        role: "malicious",
        attackType: "scale",
      }),
    );

    expect(result.clients.filter(({ role }) => role === "honest")).toHaveLength(
      3,
    );

    expect(result.rounds).toHaveLength(2);

    expect(result.rounds[0]).toEqual(
      expect.objectContaining({
        roundNumber: 1,
        participantCount: 4,
        contributorCount: 4,
        totalSampleCount: 128,
      }),
    );

    expect(result.rounds[1].weightedTrainingAccuracy).toBeCloseTo(0.8);

    expect(result.experiment.status).toBe("completed");

    expect(progressEvents[0]).toEqual(
      expect.objectContaining({
        type: "experiment_created",
        totalRounds: 2,
        aggregationStrategy: "fedavg",
      }),
    );

    expect(
      progressEvents.filter(({ type }) => type === "client_ready"),
    ).toHaveLength(4);

    expect(
      progressEvents.filter(({ type }) => type === "round_started"),
    ).toHaveLength(2);

    expect(
      progressEvents.filter(({ type }) => type === "client_training"),
    ).toHaveLength(8);

    expect(
      progressEvents.filter(({ type }) => type === "client_submitted"),
    ).toHaveLength(8);

    expect(
      progressEvents.filter(({ type }) => type === "client_attacked"),
    ).toHaveLength(2);

    expect(
      progressEvents.filter(({ type }) => type === "aggregation_started"),
    ).toHaveLength(2);

    expect(
      progressEvents.filter(({ type }) => type === "round_completed"),
    ).toHaveLength(2);

    expect(progressEvents[progressEvents.length - 1]).toEqual(
      expect.objectContaining({
        type: "experiment_completed",
        totalRounds: 2,
      }),
    );

    for (const call of registerClient.mock.calls) {
      expect(call[1]).not.toHaveProperty("transactions");
    }
  });

  it("marks a created experiment failed when federation setup throws", async () => {
    const originalError = new Error(
      "Federation setup failed.",
    );

    const createExperiment = vi.fn(
      async () => makeExperiment("draft"),
    );

    const startExperiment = vi.fn(
      async () => {
        throw originalError;
      },
    );

    const failExperiment = vi.fn(
      async () => makeExperiment("failed"),
    );

    const api = {
      createExperiment,
      startExperiment,
      failExperiment,
    } as unknown as PrivateMeshClient;

    await expect(
      runMultiClientSimulation(api),
    ).rejects.toBe(originalError);

    expect(
      failExperiment,
    ).toHaveBeenCalledOnce();

    expect(
      failExperiment,
    ).toHaveBeenCalledWith(
      "experiment-1",
    );
  });

  it("preserves the original error when failure recovery also throws", async () => {
    const originalError = new Error(
      "Federation setup failed.",
    );

    const recoveryError = new Error(
      "Failure recovery failed.",
    );

    const createExperiment = vi.fn(
      async () => makeExperiment("draft"),
    );

    const startExperiment = vi.fn(
      async () => {
        throw originalError;
      },
    );

    const failExperiment = vi.fn(
      async () => {
        throw recoveryError;
      },
    );

    const api = {
      createExperiment,
      startExperiment,
      failExperiment,
    } as unknown as PrivateMeshClient;

    await expect(
      runMultiClientSimulation(api),
    ).rejects.toBe(originalError);

    expect(
      failExperiment,
    ).toHaveBeenCalledOnce();

    expect(
      failExperiment,
    ).toHaveBeenCalledWith(
      "experiment-1",
    );
  });

  it("rejects fewer than two selected institutions before API work", async () => {
    const api = {
      createExperiment: vi.fn(),
    } as unknown as PrivateMeshClient;

    await expect(
      runMultiClientSimulation(api, {
        institutions: ["northstar"],
      }),
    ).rejects.toThrow("Simulation requires between 2 and 4 institutions.");

    expect(api.createExperiment).not.toHaveBeenCalled();
  });

  it("rejects duplicate selected institutions before API work", async () => {
    const api = {
      createExperiment: vi.fn(),
    } as unknown as PrivateMeshClient;

    await expect(
      runMultiClientSimulation(api, {
        institutions: ["northstar", "northstar"],
      }),
    ).rejects.toThrow("Simulation institutions must be unique.");

    expect(api.createExperiment).not.toHaveBeenCalled();
  });

  it("rejects an attacker that is not in the selected federation", async () => {
    const api = {
      createExperiment: vi.fn(),
    } as unknown as PrivateMeshClient;

    await expect(
      runMultiClientSimulation(api, {
        institutions: ["northstar", "atlas", "meridian"],
        attack: {
          institution: "nova",
          attack: {
            type: "scale",
            factor: 20,
          },
        },
      }),
    ).rejects.toThrow(
      "Attack institution is not part of the selected simulation.",
    );

    expect(api.createExperiment).not.toHaveBeenCalled();
  });

  it("rejects invalid simulation settings before API work", async () => {
    const api = {
      createExperiment: vi.fn(),
    } as unknown as PrivateMeshClient;

    await expect(
      runMultiClientSimulation(api, {
        rounds: 0,
      }),
    ).rejects.toThrow("rounds must be an integer");

    expect(api.createExperiment).not.toHaveBeenCalled();
  });
});
