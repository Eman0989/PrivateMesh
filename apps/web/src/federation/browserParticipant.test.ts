import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import type {
  AggregatedModel,
  Experiment,
  FederatedClient,
  PrivateMeshClient,
  TrainingRound,
  UpdateSubmissionResult,
} from '../api/privateMeshClient'

import { generateFraudDataset } from '../ml/fraudDataset'

import {
  BrowserFederationParticipant,
} from './browserParticipant'

function makeExperiment(): Experiment {
  return {
    id: 'experiment-1',
    name: 'Fraud federation',
    description: null,
    rounds: 3,
    minimum_clients: 2,
    local_epochs: 1,
    learning_rate: 0.001,
    aggregation_strategy: 'fedavg',
    model_type: 'logistic_regression',
    dataset_type: 'synthetic_fraud',
    differential_privacy_enabled: false,
    clipping_norm: 1.0,
    noise_multiplier: 0.8,
    delta: 1e-5,
    secure_aggregation_enabled: false,
    secure_aggregation_mask_scale: 1,
    status: 'running',
    created_at:
      '2026-08-07T09:00:00Z',
    started_at:
      '2026-08-07T09:01:00Z',
    completed_at: null,
  }
}

function makeClient(
  datasetSize: number,
): FederatedClient {
  return {
    id: 'client-1',
    experiment_id: 'experiment-1',
    client_key:
      'northstar-browser',
    display_name:
      'Northstar Browser',
    organization:
      'Northstar Bank',
    device_type: 'browser',
    dataset_size: datasetSize,
    feature_count: 12,
    status: 'training',
    connected_at:
      '2026-08-07T09:00:00Z',
    ready_at:
      '2026-08-07T09:00:30Z',
    last_seen_at:
      '2026-08-07T09:01:00Z',
  }
}

function makeRound(
  roundNumber: number,
): TrainingRound {
  return {
    id: `round-${roundNumber}`,
    experiment_id:
      'experiment-1',
    round_number: roundNumber,
    participant_client_ids: [
      'client-1',
      'client-2',
    ],
    expected_updates: 2,
    received_updates: 0,
    model_dimension: 12,
    status: 'collecting_updates',
    created_at:
      '2026-08-07T09:02:00Z',
    completed_at: null,
  }
}

function makeAggregate(): AggregatedModel {
  return {
    id: 'aggregate-1',
    experiment_id:
      'experiment-1',
    round_id: 'round-1',
    round_number: 1,
    strategy: 'fedavg',
    total_sample_count: 2000,
    contributor_count: 2,
    weights: Array.from(
      { length: 12 },
      () => 0.15,
    ),
    bias: -0.05,
    weighted_training_loss: 0.4,
    weighted_training_accuracy: 0.82,
    aggregated_at:
      '2026-08-07T09:03:00Z',
  }
}

function makeSubmission(
  round: TrainingRound,
): UpdateSubmissionResult {
  return {
    update: {
      id: 'update-1',
      experiment_id:
        'experiment-1',
      round_id: round.id,
      client_id: 'client-1',
      sample_count: 128,
      weights: Array.from(
        { length: 12 },
        () => 0.2,
      ),
      bias: 0.1,
      training_loss: 0.3,
      training_accuracy: 0.85,
      submitted_at:
        '2026-08-07T09:04:00Z',
    },
    training_round: {
      ...round,
      received_updates: 1,
    },
  }
}

function makeApi(
  round: TrainingRound,
): PrivateMeshClient {
  return {
    getExperiment: vi.fn(
      async () => makeExperiment(),
    ),

    listRounds: vi.fn(
      async () => [
        {
          ...makeRound(1),
          status: 'completed',
          completed_at:
            '2026-08-07T09:03:00Z',
        },
        round,
      ],
    ),

    getAggregate: vi.fn(
      async () => makeAggregate(),
    ),

    submitUpdate: vi.fn(
      async () =>
        makeSubmission(round),
    ),
  } as unknown as PrivateMeshClient
}

describe(
  'BrowserFederationParticipant',
  () => {
    it(
      'trains round one locally and submits an update',
      async () => {
        const dataset =
          generateFraudDataset({
            institution:
              'northstar',
            size: 128,
            seed: 4001,
          })

        const round =
          makeRound(1)

        const api =
          makeApi(round)

        const participant =
          new BrowserFederationParticipant(
            api,
            'experiment-1',
            makeClient(
              dataset.transactions
                .length,
            ),
            dataset,
          )

        const result =
          await participant.executeRound(
            round,
          )

        expect(
          result.previousGlobalModel,
        ).toBeNull()

        expect(
          result.privacyDiagnostics,
        ).toBeNull()

        expect(
          api.submitUpdate,
        ).toHaveBeenCalledOnce()

        expect(
          api.getAggregate,
        ).not.toHaveBeenCalled()
      },
    )

    it(
      'loads the previous FedAvg model before round two',
      async () => {
        const dataset =
          generateFraudDataset({
            institution:
              'northstar',
            size: 128,
            seed: 4002,
          })

        const round =
          makeRound(2)

        const api =
          makeApi(round)

        const participant =
          new BrowserFederationParticipant(
            api,
            'experiment-1',
            makeClient(
              dataset.transactions
                .length,
            ),
            dataset,
          )

        const result =
          await participant.executeRound(
            round,
          )

        expect(
          api.getAggregate,
        ).toHaveBeenCalledWith(
          'experiment-1',
          'round-1',
        )

        expect(
          result.previousGlobalModel
            ?.weights,
        ).toHaveLength(12)

        expect(
          api.submitUpdate,
        ).toHaveBeenCalledOnce()
      },
    )

    it(
      'clips the submitted local update when differential privacy is enabled',
      async () => {
        const dataset =
          generateFraudDataset({
            institution:
              'northstar',
            size: 128,
            seed: 4010,
          })

        const round =
          makeRound(1)

        const api =
          makeApi(round)

        const participant =
          new BrowserFederationParticipant(
            api,
            'experiment-1',
            makeClient(
              dataset.transactions
                .length,
            ),
            dataset,
          )

        const result =
          await participant.executeRound(
            round,
            {
              shuffle: false,
              privacy: {
                enabled: true,
                clippingNorm: 0.01,
                noiseMultiplier: 0,
                delta: 1e-5,
              },
            },
          )

        expect(
          result.privacyDiagnostics,
        ).not.toBeNull()

        expect(
          result.privacyDiagnostics
            ?.enabled,
        ).toBe(true)

        expect(
          result.privacyDiagnostics
            ?.clippedDeltaNorm ??
            Infinity,
        ).toBeLessThanOrEqual(
          0.010000001,
        )

        const submitUpdate =
          vi.mocked(
            api.submitUpdate,
          )

        expect(
          submitUpdate,
        ).toHaveBeenCalledOnce()

        const submittedPayload =
          submitUpdate.mock.calls[0][3]

        const submittedNorm =
          Math.sqrt(
            submittedPayload.weights
              .reduce(
                (
                  total,
                  weight,
                ) =>
                  total +
                  weight *
                    weight,
                0,
              ) +
              submittedPayload.bias *
                submittedPayload.bias,
          )

        expect(
          submittedNorm,
        ).toBeLessThanOrEqual(
          0.010000001,
        )
      },
    )

    it(
      'rejects rounds the client was not selected for',
      async () => {
        const dataset =
          generateFraudDataset({
            institution:
              'atlas',
            size: 128,
            seed: 4003,
          })

        const round = {
          ...makeRound(1),
          participant_client_ids: [
            'another-client',
          ],
        }

        const api =
          makeApi(round)

        const participant =
          new BrowserFederationParticipant(
            api,
            'experiment-1',
            makeClient(
              dataset.transactions
                .length,
            ),
            dataset,
          )

        await expect(
          participant.executeRound(
            round,
          ),
        ).rejects.toThrow(
          'not a participant',
        )

        expect(
          api.submitUpdate,
        ).not.toHaveBeenCalled()
      },
    )

    it(
      'rejects an incompatible round model dimension',
      async () => {
        const dataset =
          generateFraudDataset({
            institution:
              'meridian',
            size: 128,
            seed: 4004,
          })

        const round = {
          ...makeRound(1),
          model_dimension: 10,
        }

        const api =
          makeApi(round)

        const participant =
          new BrowserFederationParticipant(
            api,
            'experiment-1',
            makeClient(
              dataset.transactions
                .length,
            ),
            dataset,
          )

        await expect(
          participant.executeRound(
            round,
          ),
        ).rejects.toThrow(
          'model dimension',
        )
      },
    )

    it(
      'rejects an unfinished previous round',
      async () => {
        const dataset =
          generateFraudDataset({
            institution:
              'nova',
            size: 128,
            seed: 4005,
          })

        const round =
          makeRound(2)

        const api =
          makeApi(round)

        const unfinishedRound: TrainingRound = {
          ...makeRound(1),
          status: 'ready_to_aggregate',
        }

        api.listRounds = vi.fn(
          async () => [
            unfinishedRound,
            round,
          ],
        )

        const participant =
          new BrowserFederationParticipant(
            api,
            'experiment-1',
            makeClient(
              dataset.transactions
                .length,
            ),
            dataset,
          )

        await expect(
          participant.executeRound(
            round,
          ),
        ).rejects.toThrow(
          'is not completed',
        )

        expect(
          api.getAggregate,
        ).not.toHaveBeenCalled()
      },
    )
  },
)
