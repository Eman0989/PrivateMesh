import { describe, expect, it, vi } from "vitest";

import type {
  Experiment,
  FederatedClient,
  PrivateMeshClient,
  TrainingRound,
} from "../api/privateMeshClient";

import { generateFraudDataset } from "../ml/fraudDataset";

import type { FederatedUpdatePayload } from "../ml/federationUpdate";

import type { WeightedModelMask } from "../secureAggregation/pairwiseMasking";

import { BrowserFederationParticipant } from "./browserParticipant";

function makeExperiment(): Experiment {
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
    status: "running",
    created_at: "2026-08-10T10:00:00Z",
    started_at: "2026-08-10T10:01:00Z",
    completed_at: null,
  };
}

function makeClient(datasetSize: number): FederatedClient {
  return {
    id: "client-1",
    experiment_id: "experiment-1",
    client_key: "northstar-browser",
    display_name: "Northstar Browser",
    organization: "Northstar Bank",
    device_type: "browser",
    dataset_size: datasetSize,
    feature_count: 12,
    status: "training",
    connected_at: "2026-08-10T10:00:00Z",
    ready_at: "2026-08-10T10:00:30Z",
    last_seen_at: "2026-08-10T10:00:30Z",
  };
}

function makeRound(): TrainingRound {
  return {
    id: "round-1",
    experiment_id: "experiment-1",
    round_number: 1,
    participant_client_ids: ["client-1"],
    expected_updates: 1,
    received_updates: 0,
    model_dimension: 12,
    status: "collecting_updates",
    created_at: "2026-08-10T10:02:00Z",
    completed_at: null,
  };
}

function makeApi(
  submittedPayloads: FederatedUpdatePayload[],
): PrivateMeshClient {
  const round = makeRound();

  return {
    getExperiment: vi.fn(async () => makeExperiment()),

    submitUpdate: vi.fn(
      async (
        experimentId: string,
        roundId: string,
        clientId: string,
        payload: FederatedUpdatePayload,
      ) => {
        submittedPayloads.push({
          ...payload,
          weights: [...payload.weights],
        });

        return {
          update: {
            id: "update-1",
            experiment_id: experimentId,
            round_id: roundId,
            client_id: clientId,
            sample_count: payload.sample_count,
            weights: [...payload.weights],
            bias: payload.bias,
            training_loss: payload.training_loss,
            training_accuracy: payload.training_accuracy,
            submitted_at: "2026-08-10T10:03:00Z",
          },
          training_round: {
            ...round,
            received_updates: 1,
            status: "ready_to_aggregate" as const,
          },
        };
      },
    ),
  } as unknown as PrivateMeshClient;
}

describe("BrowserFederationParticipant secure aggregation", () => {
  it("applies the weighted mask immediately before submission", async () => {
    const dataset = generateFraudDataset({
      institution: "northstar",
      size: 64,
      seed: 8801,
    });

    const plainPayloads: FederatedUpdatePayload[] = [];
    const maskedPayloads: FederatedUpdatePayload[] = [];

    const plainParticipant = new BrowserFederationParticipant(
      makeApi(plainPayloads),
      "experiment-1",
      makeClient(dataset.transactions.length),
      dataset,
    );

    const maskedParticipant = new BrowserFederationParticipant(
      makeApi(maskedPayloads),
      "experiment-1",
      makeClient(dataset.transactions.length),
      dataset,
    );

    const mask: WeightedModelMask = {
      weights: Array.from({ length: 12 }, (_, index) => index + 1),
      bias: 6,
    };

    await plainParticipant.executeRound(makeRound(), {
      shuffle: false,
    });

    await maskedParticipant.executeRound(makeRound(), {
      shuffle: false,
      secureAggregationMask: mask,
    });

    const plain = plainPayloads[0];
    const masked = maskedPayloads[0];

    if (!plain || !masked) {
      throw new Error("Expected both test submissions.");
    }

    expect(masked.sample_count).toBe(plain.sample_count);

    expect(masked.training_loss).toBe(plain.training_loss);

    expect(masked.training_accuracy).toBe(plain.training_accuracy);

    for (let index = 0; index < mask.weights.length; index += 1) {
      expect(masked.weights[index] - plain.weights[index]).toBeCloseTo(
        mask.weights[index] / plain.sample_count,
        12,
      );
    }

    expect(masked.bias - plain.bias).toBeCloseTo(
      mask.bias / plain.sample_count,
      12,
    );
  });

  it("applies secure masking after the poisoning attack", async () => {
    const dataset = generateFraudDataset({
      institution: "nova",
      size: 64,
      seed: 8802,
    });

    const attackedPayloads: FederatedUpdatePayload[] = [];
    const securedPayloads: FederatedUpdatePayload[] = [];

    const attackedParticipant = new BrowserFederationParticipant(
      makeApi(attackedPayloads),
      "experiment-1",
      makeClient(dataset.transactions.length),
      dataset,
    );

    const securedParticipant = new BrowserFederationParticipant(
      makeApi(securedPayloads),
      "experiment-1",
      makeClient(dataset.transactions.length),
      dataset,
    );

    const mask: WeightedModelMask = {
      weights: Array.from({ length: 12 }, () => 8),
      bias: -4,
    };

    const attackProfile = {
      role: "malicious" as const,
      attack: {
        type: "scale" as const,
        factor: 20,
      },
    };

    await attackedParticipant.executeRound(makeRound(), {
      shuffle: false,
      attackProfile,
    });

    await securedParticipant.executeRound(makeRound(), {
      shuffle: false,
      attackProfile,
      secureAggregationMask: mask,
    });

    const attacked = attackedPayloads[0];
    const secured = securedPayloads[0];

    if (!attacked || !secured) {
      throw new Error("Expected both attack submissions.");
    }

    for (let index = 0; index < mask.weights.length; index += 1) {
      expect(secured.weights[index] - attacked.weights[index]).toBeCloseTo(
        mask.weights[index] / attacked.sample_count,
        12,
      );
    }

    expect(secured.bias - attacked.bias).toBeCloseTo(
      mask.bias / attacked.sample_count,
      12,
    );
  });
});
