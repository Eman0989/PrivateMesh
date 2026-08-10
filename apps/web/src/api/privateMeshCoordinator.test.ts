import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import type {
  AggregatedModel,
  Experiment,
  FederatedClient,
  TrainingRound,
} from './privateMeshClient'

import {
  PrivateMeshClient,
} from './privateMeshClient'

function jsonResponse(
  body: unknown,
): Response {
  return new Response(
    JSON.stringify(body),
    {
      status: 200,
      headers: {
        'Content-Type':
          'application/json',
      },
    },
  )
}

function makeExperiment(
  status: Experiment['status'],
): Experiment {
  return {
    id: 'experiment-1',
    name: 'Four-bank federation',
    description:
      'Deterministic browser simulation',
    rounds: 3,
    minimum_clients: 4,
    local_epochs: 1,
    learning_rate: 0.01,
    aggregation_strategy: 'fedavg',
    model_type:
      'logistic_regression',
    dataset_type: 'synthetic_fraud',
    differential_privacy_enabled: false,
    clipping_norm: 1.0,
    noise_multiplier: 0.8,
    delta: 1e-5,
    secure_aggregation_enabled: false,
    secure_aggregation_mask_scale: 1,
    status,
    created_at:
      '2026-08-07T09:00:00Z',
    started_at:
      status === 'draft'
        ? null
        : '2026-08-07T09:01:00Z',
    completed_at: null,
  }
}

function makeRound(): TrainingRound {
  return {
    id: 'round-1',
    experiment_id:
      'experiment-1',
    round_number: 1,
    participant_client_ids: [
      'client-1',
      'client-2',
      'client-3',
      'client-4',
    ],
    expected_updates: 4,
    received_updates: 0,
    model_dimension: 12,
    status:
      'collecting_updates',
    created_at:
      '2026-08-07T09:02:00Z',
    completed_at: null,
  }
}

function makeClient(
  id: string,
): FederatedClient {
  return {
    id,
    experiment_id:
      'experiment-1',
    client_key: id,
    display_name: id,
    organization: id,
    device_type: 'browser',
    dataset_size: 256,
    feature_count: 12,
    status: 'ready',
    connected_at:
      '2026-08-07T09:01:00Z',
    ready_at:
      '2026-08-07T09:01:30Z',
    last_seen_at:
      '2026-08-07T09:01:30Z',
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
    total_sample_count: 1024,
    contributor_count: 4,
    weights: Array.from(
      { length: 12 },
      () => 0.1,
    ),
    bias: 0.01,
    weighted_training_loss: 0.4,
    weighted_training_accuracy: 0.82,
    aggregated_at:
      '2026-08-07T09:03:00Z',
  }
}

describe(
  'PrivateMesh coordinator client',
  () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it(
      'creates a federated experiment',
      async () => {
        const fetchMock =
          vi.fn<typeof fetch>(
            async () =>
              jsonResponse(
                makeExperiment('draft'),
              ),
          )

        vi.stubGlobal(
          'fetch',
          fetchMock,
        )

        const api =
          new PrivateMeshClient()

        await api.createExperiment({
          name:
            'Four-bank federation',
          description:
            'Deterministic browser simulation',
          rounds: 3,
          minimum_clients: 4,
          local_epochs: 1,
          learning_rate: 0.01,
          aggregation_strategy:
            'fedavg',
          model_type:
            'logistic_regression',
          dataset_type:
            'synthetic_fraud',
        })

        expect(
          fetchMock,
        ).toHaveBeenCalledOnce()

        const [
          url,
          init,
        ] = fetchMock.mock.calls[0]

        expect(url).toBe(
          '/api/v1/experiments',
        )

        expect(
          init?.method,
        ).toBe('POST')

        expect(
          JSON.parse(
            init?.body as string,
          ),
        ).toEqual({
          name:
            'Four-bank federation',
          description:
            'Deterministic browser simulation',
          rounds: 3,
          minimum_clients: 4,
          local_epochs: 1,
          learning_rate: 0.01,
          aggregation_strategy:
            'fedavg',
          model_type:
            'logistic_regression',
          dataset_type:
            'synthetic_fraud',
        })
      },
    )

    it(
      'opens the experiment for clients',
      async () => {
        const fetchMock =
          vi.fn<typeof fetch>(
            async () =>
              jsonResponse(
                makeExperiment(
                  'waiting_for_clients',
                ),
              ),
          )

        vi.stubGlobal(
          'fetch',
          fetchMock,
        )

        const api =
          new PrivateMeshClient()

        await api.startExperiment(
          'experiment-1',
        )

        expect(
          fetchMock.mock.calls[0][0],
        ).toBe(
          '/api/v1/experiments/' +
            'experiment-1/start',
        )

        expect(
          fetchMock.mock.calls[0][1]
            ?.method,
        ).toBe('POST')
      },
    )

    it(
      'lists registered clients',
      async () => {
        const clients = [
          makeClient('client-1'),
          makeClient('client-2'),
          makeClient('client-3'),
          makeClient('client-4'),
        ]

        const fetchMock =
          vi.fn<typeof fetch>(
            async () =>
              jsonResponse(clients),
          )

        vi.stubGlobal(
          'fetch',
          fetchMock,
        )

        const api =
          new PrivateMeshClient()

        const result =
          await api.listClients(
            'experiment-1',
          )

        expect(result).toHaveLength(4)

        expect(
          fetchMock.mock.calls[0][0],
        ).toBe(
          '/api/v1/experiments/' +
            'experiment-1/clients',
        )
      },
    )

    it(
      'starts the next training round',
      async () => {
        const fetchMock =
          vi.fn<typeof fetch>(
            async () =>
              jsonResponse(
                makeRound(),
              ),
          )

        vi.stubGlobal(
          'fetch',
          fetchMock,
        )

        const api =
          new PrivateMeshClient()

        const round =
          await api.startRound(
            'experiment-1',
          )

        expect(
          round.round_number,
        ).toBe(1)

        expect(
          fetchMock.mock.calls[0][0],
        ).toBe(
          '/api/v1/experiments/' +
            'experiment-1/rounds',
        )

        expect(
          fetchMock.mock.calls[0][1]
            ?.method,
        ).toBe('POST')
      },
    )

    it(
      'triggers FedAvg aggregation',
      async () => {
        const fetchMock =
          vi.fn<typeof fetch>(
            async () =>
              jsonResponse(
                makeAggregate(),
              ),
          )

        vi.stubGlobal(
          'fetch',
          fetchMock,
        )

        const api =
          new PrivateMeshClient()

        const aggregate =
          await api.aggregateRound(
            'experiment-1',
            'round-1',
          )

        expect(
          aggregate.contributor_count,
        ).toBe(4)

        expect(
          aggregate.strategy,
        ).toBe('fedavg')

        expect(
          fetchMock.mock.calls[0][0],
        ).toBe(
          '/api/v1/experiments/' +
            'experiment-1/rounds/' +
            'round-1/aggregate',
        )

        expect(
          fetchMock.mock.calls[0][1]
            ?.method,
        ).toBe('POST')
      },
    )
  },
)
