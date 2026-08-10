import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import type {
  Experiment,
  FederatedClient,
  PrivateMeshClient,
  TrainingRound,
  UpdateSubmissionResult,
} from '../api/privateMeshClient'

import { generateFraudDataset } from '../ml/fraudDataset'

import {
  enrollBrowserParticipant,
  executeSelectedRound,
  findSelectedRound,
} from './browserFederation'

function makeClient(
  datasetSize: number,
  status:
    | 'connected'
    | 'ready'
    | 'training' = 'ready',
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
    status,
    connected_at:
      '2026-08-07T09:00:00Z',
    ready_at:
      status === 'connected'
        ? null
        : '2026-08-07T09:00:30Z',
    last_seen_at:
      '2026-08-07T09:00:30Z',
  }
}

function makeRound(
  roundNumber: number,
  status:
    TrainingRound['status'] =
      'collecting_updates',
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
    status,
    created_at:
      '2026-08-07T09:01:00Z',
    completed_at:
      status === 'completed'
        ? '2026-08-07T09:02:00Z'
        : null,
  }
}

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
      '2026-08-07T09:00:30Z',
    completed_at: null,
  }
}

function makeSubmission(
  round: TrainingRound,
  datasetSize: number,
): UpdateSubmissionResult {
  return {
    update: {
      id: 'update-1',
      experiment_id:
        'experiment-1',
      round_id: round.id,
      client_id: 'client-1',
      sample_count: datasetSize,
      weights: Array.from(
        { length: 12 },
        () => 0.1,
      ),
      bias: 0.01,
      training_loss: 0.4,
      training_accuracy: 0.8,
      submitted_at:
        '2026-08-07T09:03:00Z',
    },
    training_round: {
      ...round,
      received_updates: 1,
    },
  }
}

describe(
  'browser federation lifecycle',
  () => {
    it(
      'registers browser metadata and marks the client ready',
      async () => {
        const dataset =
          generateFraudDataset({
            institution:
              'northstar',
            size: 128,
            seed: 5001,
          })

        const connectedClient =
          makeClient(
            dataset.transactions.length,
            'connected',
          )

        const readyClient =
          makeClient(
            dataset.transactions.length,
            'ready',
          )

        const api = {
          registerClient: vi.fn(
            async () => connectedClient,
          ),
          markReady: vi.fn(
            async () => readyClient,
          ),
        }

        const enrollment =
          await enrollBrowserParticipant(
            api as unknown as PrivateMeshClient,
            'experiment-1',
            dataset,
            {
              clientKey:
                'northstar-browser',
              displayName:
                'Northstar Browser',
              organization:
                'Northstar Bank',
            },
          )

        expect(
          api.registerClient,
        ).toHaveBeenCalledWith(
          'experiment-1',
          {
            client_key:
              'northstar-browser',
            display_name:
              'Northstar Browser',
            organization:
              'Northstar Bank',
            device_type: 'browser',
            dataset_size: 128,
            feature_count: 12,
          },
        )

        expect(
          api.markReady,
        ).toHaveBeenCalledWith(
          'experiment-1',
          'client-1',
        )

        expect(
          enrollment.client.status,
        ).toBe('ready')

        expect(
          enrollment.participant.dataset,
        ).toBe(dataset)
      },
    )

    it(
      'does not send raw transactions during enrollment',
      async () => {
        const dataset =
          generateFraudDataset({
            institution: 'atlas',
            size: 64,
            seed: 5002,
          })

        const connectedClient =
          makeClient(
            dataset.transactions.length,
            'connected',
          )

        const readyClient =
          makeClient(
            dataset.transactions.length,
            'ready',
          )

        const registerClient =
          vi.fn(
            async () => connectedClient,
          )

        const api = {
          registerClient,
          markReady: vi.fn(
            async () => readyClient,
          ),
        }

        await enrollBrowserParticipant(
          api as unknown as PrivateMeshClient,
          'experiment-1',
          dataset,
          {
            clientKey: 'atlas-browser',
            displayName:
              'Atlas Browser',
            organization:
              'Atlas Bank',
          },
        )

        expect(
          registerClient,
        ).toHaveBeenCalledWith(
          'experiment-1',
          expect.not.objectContaining({
            transactions:
              expect.anything(),
          }),
        )
      },
    )

    it(
      'discovers the latest round selected for this client',
      async () => {
        const api = {
          listRounds: vi.fn(
            async () => [
              makeRound(
                1,
                'completed',
              ),
              makeRound(2),
              makeRound(3),
            ],
          ),
        }

        const round =
          await findSelectedRound(
            api as unknown as PrivateMeshClient,
            'experiment-1',
            'client-1',
          )

        expect(
          round?.round_number,
        ).toBe(3)
      },
    )

    it(
      'ignores rounds where the browser was not selected',
      async () => {
        const unselectedRound: TrainingRound = {
          ...makeRound(1),
          participant_client_ids: [
            'client-99',
          ],
        }

        const api = {
          listRounds: vi.fn(
            async () => [
              unselectedRound,
            ],
          ),
        }

        const round =
          await findSelectedRound(
            api as unknown as PrivateMeshClient,
            'experiment-1',
            'client-1',
          )

        expect(round).toBeNull()
      },
    )

    it(
      'discovers and executes the selected training round',
      async () => {
        const dataset =
          generateFraudDataset({
            institution:
              'meridian',
            size: 64,
            seed: 5003,
          })

        const round =
          makeRound(1)

        const readyClient =
          makeClient(
            dataset.transactions.length,
            'ready',
          )

        const api = {
          listRounds: vi.fn(
            async () => [round],
          ),

          getExperiment: vi.fn(
            async () =>
              makeExperiment(),
          ),

          submitUpdate: vi.fn(
            async () =>
              makeSubmission(
                round,
                dataset.transactions
                  .length,
              ),
          ),
        }

        const enrollment =
          await enrollBrowserParticipant(
            {
              ...api,
              registerClient: vi.fn(
                async () => ({
                  ...readyClient,
                  status:
                    'connected' as const,
                }),
              ),
              markReady: vi.fn(
                async () =>
                  readyClient,
              ),
            } as unknown as PrivateMeshClient,
            'experiment-1',
            dataset,
            {
              clientKey:
                'meridian-browser',
              displayName:
                'Meridian Browser',
              organization:
                'Meridian Bank',
            },
          )

        const result =
          await executeSelectedRound(
            enrollment.participant,
          )

        expect(result).not.toBeNull()

        expect(
          result?.round.id,
        ).toBe('round-1')

        expect(
          api.submitUpdate,
        ).toHaveBeenCalledOnce()
      },
    )
  },
)
