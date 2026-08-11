import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  PrivateMeshApiError,
  PrivateMeshClient,
} from './privateMeshClient'

afterEach(() => {
  vi.unstubAllGlobals()
})

function jsonResponse(
  body: unknown,
  status = 200,
): Response {
  return new Response(
    JSON.stringify(body),
    {
      status,
      headers: {
        'Content-Type':
          'application/json',
      },
    },
  )
}

describe('PrivateMeshClient', () => {
  it('lists persisted experiments', async () => {
    const responseBody = [
      {
        id: 'experiment-new',
        name: 'Newest federation',
        status: 'completed',
        created_at: '2026-08-11T10:00:00Z',
      },
      {
        id: 'experiment-old',
        name: 'Earlier federation',
        status: 'completed',
        created_at: '2026-08-10T10:00:00Z',
      },
    ]

    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        jsonResponse(responseBody),
    )

    vi.stubGlobal(
      'fetch',
      fetchMock,
    )

    const api =
      new PrivateMeshClient(
        'http://127.0.0.1:8000/',
      )

    const experiments =
      await api.listExperiments()

    expect(fetchMock).toHaveBeenCalledOnce()

    expect(
      fetchMock.mock.calls[0][0],
    ).toBe(
      'http://127.0.0.1:8000' +
        '/api/v1/experiments',
    )

    expect(
      fetchMock.mock.calls[0][1],
    ).toEqual({
      headers: {
        Accept: 'application/json',
      },
    })

    expect(experiments).toEqual(
      responseBody,
    )
  })

  it('fails an unfinished experiment', async () => {
    const responseBody = {
      id: 'experiment-1',
      status: 'failed',
      completed_at: '2026-08-11T14:00:00Z',
    }

    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        jsonResponse(responseBody),
    )

    vi.stubGlobal(
      'fetch',
      fetchMock,
    )

    const api =
      new PrivateMeshClient(
        'http://127.0.0.1:8000/',
      )

    const experiment =
      await api.failExperiment(
        'experiment-1',
      )

    expect(fetchMock).toHaveBeenCalledOnce()

    const [
      url,
      init,
    ] = fetchMock.mock.calls[0]

    expect(url).toBe(
      'http://127.0.0.1:8000' +
        '/api/v1/experiments/' +
        'experiment-1/fail',
    )

    expect(init?.method).toBe('POST')
    expect(experiment).toEqual(
      responseBody,
    )
  })

  it('registers a browser client', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        jsonResponse({
          id: 'client-1',
          status: 'connected',
        }),
    )

    vi.stubGlobal(
      'fetch',
      fetchMock,
    )

    const api =
      new PrivateMeshClient(
        'http://127.0.0.1:8000/',
      )

    await api.registerClient(
      'experiment-1',
      {
        client_key: 'northstar-browser',
        display_name:
          'Northstar Browser',
        organization:
          'Northstar Bank',
        device_type: 'browser',
        dataset_size: 5000,
        feature_count: 12,
      },
    )

    expect(fetchMock).toHaveBeenCalledOnce()

    const [
      url,
      init,
    ] = fetchMock.mock.calls[0]

    expect(url).toBe(
      'http://127.0.0.1:8000' +
        '/api/v1/experiments/' +
        'experiment-1/clients',
    )

    expect(init?.method).toBe('POST')

    expect(
      JSON.parse(
        String(init?.body),
      ),
    ).toEqual({
      client_key:
        'northstar-browser',
      display_name:
        'Northstar Browser',
      organization:
        'Northstar Bank',
      device_type: 'browser',
      dataset_size: 5000,
      feature_count: 12,
    })
  })

  it('marks a client ready', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        jsonResponse({
          id: 'client-1',
          status: 'ready',
        }),
    )

    vi.stubGlobal(
      'fetch',
      fetchMock,
    )

    const api =
      new PrivateMeshClient(
        'http://localhost:8000',
      )

    await api.markReady(
      'experiment-1',
      'client-1',
    )

    expect(
      fetchMock.mock.calls[0][0],
    ).toBe(
      'http://localhost:8000' +
        '/api/v1/experiments/' +
        'experiment-1/clients/' +
        'client-1/ready',
    )
  })

  it('lists federation rounds', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        jsonResponse([
          {
            id: 'round-1',
            round_number: 1,
          },
        ]),
    )

    vi.stubGlobal(
      'fetch',
      fetchMock,
    )

    const api =
      new PrivateMeshClient(
        'http://localhost:8000',
      )

    const rounds =
      await api.listRounds(
        'experiment-1',
      )

    expect(rounds).toHaveLength(1)
    expect(rounds[0].round_number).toBe(
      1,
    )
  })

  it('lists public model updates for a round', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        jsonResponse([
          {
            id: 'update-1',
            experiment_id: 'experiment-1',
            round_id: 'round-1',
            client_id: 'client-1',
            sample_count: 1200,
            training_loss: 0.4,
            training_accuracy: 0.8,
            submitted_at: '2026-08-10T10:00:00Z',
          },
        ]),
    )

    vi.stubGlobal(
      'fetch',
      fetchMock,
    )

    const api =
      new PrivateMeshClient(
        'http://localhost:8000',
      )

    const updates =
      await api.listUpdates(
        'experiment-1',
        'round-1',
      )

    expect(updates).toHaveLength(1)

    expect(
      fetchMock.mock.calls[0][0],
    ).toBe(
      'http://localhost:8000' +
        '/api/v1/experiments/' +
        'experiment-1/rounds/' +
        'round-1/updates',
    )
  })

  it('submits a local ML update', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        jsonResponse({
          training_round: {
            received_updates: 1,
          },
        }),
    )

    vi.stubGlobal(
      'fetch',
      fetchMock,
    )

    const api =
      new PrivateMeshClient(
        'http://localhost:8000',
      )

    await api.submitUpdate(
      'experiment-1',
      'round-1',
      'client-1',
      {
        sample_count: 1200,
        weights: Array.from(
          { length: 12 },
          () => 0.1,
        ),
        bias: 0.2,
        training_loss: 0.4,
        training_accuracy: 0.8,
      },
    )

    const [
      url,
      init,
    ] = fetchMock.mock.calls[0]

    expect(url).toContain(
      '/rounds/round-1/' +
        'clients/client-1/updates',
    )

    expect(init?.method).toBe('POST')
  })

  it('retrieves an aggregated global model', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        jsonResponse({
          weights: Array.from(
            { length: 12 },
            () => 0.25,
          ),
          bias: -0.1,
        }),
    )

    vi.stubGlobal(
      'fetch',
      fetchMock,
    )

    const api =
      new PrivateMeshClient(
        'http://localhost:8000',
      )

    const aggregate =
      await api.getAggregate(
        'experiment-1',
        'round-1',
      )

    expect(
      aggregate.weights,
    ).toHaveLength(12)

    expect(aggregate.bias).toBe(-0.1)
  })

  it('turns API failures into typed errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(
        async () =>
          jsonResponse(
            {
              detail:
                'Round is not ready.',
            },
            409,
          ),
      ),
    )

    const api =
      new PrivateMeshClient(
        'http://localhost:8000',
      )

    await expect(
      api.getRound(
        'experiment-1',
        'round-1',
      ),
    ).rejects.toEqual(
      expect.objectContaining({
        name: 'PrivateMeshApiError',
        status: 409,
        detail:
          'Round is not ready.',
      }),
    )
  })

  it('uses same-origin API paths by default', async () => {
    const fetchMock = vi.fn<typeof fetch>(
      async () => jsonResponse([]),
    )

    vi.stubGlobal(
      'fetch',
      fetchMock,
    )

    const api =
      new PrivateMeshClient()

    await api.listRounds(
      'experiment-1',
    )

    expect(
      fetchMock.mock.calls[0][0],
    ).toBe(
      '/api/v1/experiments/' +
        'experiment-1/rounds',
    )
  })

  it('exposes the API error class', () => {
    const error =
      new PrivateMeshApiError(
        404,
        'Not found',
      )

    expect(error.status).toBe(404)
    expect(error.detail).toBe(
      'Not found',
    )
  })
})
