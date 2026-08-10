import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  Experiment,
  FederatedClient,
  PrivateMeshClient,
  TrainingRound,
} from "../api/privateMeshClient";

import type { FederatedUpdatePayload } from "../ml/federationUpdate";

import { trainFederatedRound } from "../ml/federatedRound";

import { generateFraudDataset } from "../ml/fraudDataset";

import { BrowserFederationParticipant } from "./browserParticipant";

vi.mock("../ml/federatedRound", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../ml/federatedRound")>();

  return {
    ...actual,
    trainFederatedRound: vi.fn(),
  };
});

function makeExperiment(): Experiment {
  return {
    id: "experiment-attack",
    name: "Attack experiment",
    description: null,
    rounds: 1,
    minimum_clients: 2,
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
    status: "running",
    created_at: "2026-08-07T10:00:00Z",
    started_at: "2026-08-07T10:01:00Z",
    completed_at: null,
  };
}

function makeClient(datasetSize: number): FederatedClient {
  return {
    id: "nova-client",
    experiment_id: "experiment-attack",
    client_key: "nova-browser",
    display_name: "Nova Browser",
    organization: "Nova Bank",
    device_type: "browser",
    dataset_size: datasetSize,
    feature_count: 12,
    status: "training",
    connected_at: "2026-08-07T10:00:00Z",
    ready_at: "2026-08-07T10:00:30Z",
    last_seen_at: "2026-08-07T10:01:00Z",
  };
}

function makeRound(): TrainingRound {
  return {
    id: "round-1",
    experiment_id: "experiment-attack",
    round_number: 1,
    participant_client_ids: ["nova-client", "another-client"],
    expected_updates: 2,
    received_updates: 0,
    model_dimension: 12,
    status: "collecting_updates",
    created_at: "2026-08-07T10:02:00Z",
    completed_at: null,
  };
}

describe("browser participant poisoning", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("poisons a trained update before submission", async () => {
    const trainedPayload: FederatedUpdatePayload = {
      sample_count: 64,
      weights: Array.from({ length: 12 }, (_, index) => (index + 1) / 100),
      bias: 0.05,
      training_loss: 0.4,
      training_accuracy: 0.82,
    };

    vi.mocked(trainFederatedRound).mockResolvedValue(trainedPayload);

    const round = makeRound();

    const submitUpdate = vi.fn(
      async (
        experimentId: string,
        roundId: string,
        clientId: string,
        payload: FederatedUpdatePayload,
      ) => ({
        update: {
          id: "update-1",
          experiment_id: experimentId,
          round_id: roundId,
          client_id: clientId,
          ...payload,
          submitted_at: "2026-08-07T10:03:00Z",
        },
        training_round: {
          ...round,
          received_updates: 1,
        },
      }),
    );

    const api = {
      getExperiment: vi.fn(async () => makeExperiment()),

      submitUpdate,
    } as unknown as PrivateMeshClient;

    const dataset = generateFraudDataset({
      institution: "nova",
      size: 64,
      seed: 7001,
    });

    const participant = new BrowserFederationParticipant(
      api,
      "experiment-attack",
      makeClient(dataset.transactions.length),
      dataset,
    );

    await participant.executeRound(round, {
      shuffle: false,
      attackProfile: {
        role: "malicious",
        attack: {
          type: "scale",
          factor: 20,
        },
      },
    });

    expect(trainFederatedRound).toHaveBeenCalledOnce();

    expect(submitUpdate).toHaveBeenCalledOnce();

    const submittedPayload = submitUpdate.mock.calls[0][3];

    expect(submittedPayload.weights).toEqual(
      trainedPayload.weights.map((weight) => weight * 20),
    );

    expect(submittedPayload.bias).toBe(1);

    expect(submittedPayload.sample_count).toBe(trainedPayload.sample_count);

    expect(submittedPayload.training_loss).toBe(trainedPayload.training_loss);

    expect(submittedPayload.training_accuracy).toBe(
      trainedPayload.training_accuracy,
    );

    expect(trainedPayload.bias).toBe(0.05);
  });
});
