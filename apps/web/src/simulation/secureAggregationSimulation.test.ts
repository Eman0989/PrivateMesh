import { describe, expect, it, vi } from "vitest";

import type {
  AggregatedModel,
  ClientReadiness,
  Experiment,
  FederatedClient,
  PrivateMeshClient,
  RegisterClientInput,
  TrainingRound,
} from "../api/privateMeshClient";

import {
  BrowserFederationParticipant,
  type ExecuteRoundResult,
} from "../federation/browserParticipant";

import { runMultiClientSimulation } from "./multiClientSimulation";

function makeExperiment(status: Experiment["status"]): Experiment {
  return {
    id: "experiment-1",
    name: "Secure aggregation test",
    description: null,
    rounds: 1,
    minimum_clients: 2,
    local_epochs: 1,
    learning_rate: 0.01,
    aggregation_strategy: "fedavg",
    model_type: "logistic_regression",
    dataset_type: "synthetic_fraud",
    differential_privacy_enabled: false,
    clipping_norm: 1,
    noise_multiplier: 0.8,
    delta: 1e-5,
    secure_aggregation_enabled: false,
    secure_aggregation_mask_scale: 1,
    status,
    created_at: "2026-08-10T10:00:00Z",
    started_at: status === "draft" ? null : "2026-08-10T10:01:00Z",
    completed_at: status === "completed" ? "2026-08-10T10:05:00Z" : null,
  };
}

function makeRound(clientIds: string[]): TrainingRound {
  return {
    id: "round-1",
    experiment_id: "experiment-1",
    round_number: 1,
    participant_client_ids: clientIds,
    expected_updates: clientIds.length,
    received_updates: 0,
    model_dimension: 12,
    status: "collecting_updates",
    created_at: "2026-08-10T10:02:00Z",
    completed_at: null,
  };
}

function makeAggregate(): AggregatedModel {
  return {
    id: "aggregate-1",
    experiment_id: "experiment-1",
    round_id: "round-1",
    round_number: 1,
    strategy: "fedavg",
    total_sample_count: 64,
    contributor_count: 2,
    weights: Array.from({ length: 12 }, () => 0.1),
    bias: 0.01,
    weighted_training_loss: 0.4,
    weighted_training_accuracy: 0.8,
    aggregated_at: "2026-08-10T10:04:00Z",
  };
}

describe("secure aggregation simulation configuration", () => {
  it("rejects secure aggregation with Coordinate Median before API work", async () => {
    const api = {
      createExperiment: vi.fn(),
    } as unknown as PrivateMeshClient;

    await expect(
      runMultiClientSimulation(api, {
        aggregationStrategy: "coordinate_median",
        secureAggregation: {
          enabled: true,
        },
      }),
    ).rejects.toThrow("supported only with FedAvg");

    expect(api.createExperiment).not.toHaveBeenCalled();
  });

  it("rejects secure aggregation with Trimmed Mean before API work", async () => {
    const api = {
      createExperiment: vi.fn(),
    } as unknown as PrivateMeshClient;

    await expect(
      runMultiClientSimulation(api, {
        aggregationStrategy: "trimmed_mean",
        secureAggregation: {
          enabled: true,
        },
      }),
    ).rejects.toThrow("supported only with FedAvg");

    expect(api.createExperiment).not.toHaveBeenCalled();
  });

  it("rejects an invalid mask scale before API work", async () => {
    const api = {
      createExperiment: vi.fn(),
    } as unknown as PrivateMeshClient;

    await expect(
      runMultiClientSimulation(api, {
        aggregationStrategy: "fedavg",
        secureAggregation: {
          enabled: true,
          maskScale: 0,
        },
      }),
    ).rejects.toThrow("maskScale must be greater than 0");

    expect(api.createExperiment).not.toHaveBeenCalled();
  });

  it("creates cancelling masks for every selected FedAvg participant", async () => {
    const registered: FederatedClient[] = [];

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
          connected_at: "2026-08-10T10:01:00Z",
          ready_at: null,
          last_seen_at: "2026-08-10T10:01:00Z",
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
        ready_at: "2026-08-10T10:01:30Z",
      };
    });

    const readiness: ClientReadiness = {
      experiment_id: "experiment-1",
      total_clients: 2,
      connected_clients: 0,
      ready_clients: 2,
      minimum_clients: 2,
      minimum_reached: true,
    };

    const startRound = vi.fn(async () =>
      makeRound(registered.map(({ id }) => id)),
    );

    const api = {
      createExperiment,
      startExperiment,
      registerClient,
      markReady,
      getReadiness: vi.fn(async () => readiness),
      startRound,
      aggregateRound: vi.fn(async () => makeAggregate()),
      getExperiment: vi.fn(async () => makeExperiment("completed")),
    } as unknown as PrivateMeshClient;

    const fakeExecution = {
      round: makeRound(["client-1", "client-2"]),
      previousGlobalModel: null,
      privacyDiagnostics: null,
      submission: {},
    } as unknown as ExecuteRoundResult;

    const executeRound = vi
      .spyOn(BrowserFederationParticipant.prototype, "executeRound")
      .mockResolvedValue(fakeExecution);

    await runMultiClientSimulation(api, {
      rounds: 1,
      datasetSize: 32,
      institutions: ["northstar", "atlas"],
      aggregationStrategy: "fedavg",
      secureAggregation: {
        enabled: true,
        maskScale: 7,
      },
    });

    expect(createExperiment).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregation_strategy: "fedavg",
        secure_aggregation_enabled: true,
        secure_aggregation_mask_scale: 7,
      }),
    );

    expect(executeRound).toHaveBeenCalledTimes(2);

    const firstMask = executeRound.mock.calls[0]?.[1]?.secureAggregationMask;

    const secondMask = executeRound.mock.calls[1]?.[1]?.secureAggregationMask;

    expect(firstMask).toBeDefined();
    expect(secondMask).toBeDefined();

    if (!firstMask || !secondMask) {
      throw new Error("Expected both secure aggregation masks.");
    }

    expect(firstMask.weights).toHaveLength(12);

    expect(secondMask.weights).toHaveLength(12);

    for (let index = 0; index < 12; index += 1) {
      expect(firstMask.weights[index] + secondMask.weights[index]).toBeCloseTo(
        0,
        12,
      );
    }

    expect(firstMask.bias + secondMask.bias).toBeCloseTo(0, 12);
  });
});
