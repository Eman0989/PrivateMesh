import type {
  FederatedUpdatePayload,
} from '../ml/federationUpdate'

export type ExperimentStatus =
  | 'draft'
  | 'waiting_for_clients'
  | 'running'
  | 'completed'
  | 'failed'

export type ClientStatus =
  | 'connected'
  | 'ready'
  | 'training'
  | 'submitted'
  | 'disconnected'

export type RoundStatus =
  | 'collecting_updates'
  | 'ready_to_aggregate'
  | 'aggregating'
  | 'completed'
  | 'failed'

export interface Experiment {
  id: string
  name: string
  description: string | null
  rounds: number
  minimum_clients: number
  local_epochs: number
  learning_rate: number
  aggregation_strategy:
    | 'fedavg'
    | 'coordinate_median'
    | 'trimmed_mean'
  model_type: 'logistic_regression'
  dataset_type: 'synthetic_fraud'
  differential_privacy_enabled: boolean
  clipping_norm: number
  noise_multiplier: number
  delta: number
  secure_aggregation_enabled: boolean
  secure_aggregation_mask_scale: number
  status: ExperimentStatus
  created_at: string
  started_at: string | null
  completed_at: string | null
}

export interface CreateExperimentInput {
  name: string
  description?: string | null
  rounds?: number
  minimum_clients?: number
  local_epochs?: number
  learning_rate?: number
  aggregation_strategy?:
    | 'fedavg'
    | 'coordinate_median'
    | 'trimmed_mean'
  model_type?: 'logistic_regression'
  dataset_type?: 'synthetic_fraud'
  differential_privacy_enabled?: boolean
  clipping_norm?: number
  noise_multiplier?: number
  delta?: number
  secure_aggregation_enabled?: boolean
  secure_aggregation_mask_scale?: number
}

export interface RegisterClientInput {
  client_key: string
  display_name: string
  organization: string
  device_type?: 'browser' | 'simulator'
  dataset_size: number
  feature_count: number
}

export interface FederatedClient {
  id: string
  experiment_id: string
  client_key: string
  display_name: string
  organization: string
  device_type: 'browser' | 'simulator'
  dataset_size: number
  feature_count: number
  status: ClientStatus
  connected_at: string
  ready_at: string | null
  last_seen_at: string
}

export interface TrainingRound {
  id: string
  experiment_id: string
  round_number: number
  participant_client_ids: string[]
  expected_updates: number
  received_updates: number
  model_dimension: number
  status: RoundStatus
  created_at: string
  completed_at: string | null
}

export interface AggregatedModel {
  id: string
  experiment_id: string
  round_id: string
  round_number: number
  strategy: string
  total_sample_count: number
  contributor_count: number
  weights: number[]
  bias: number
  weighted_training_loss: number | null
  weighted_training_accuracy: number | null
  aggregated_at: string
}

export interface LocalModelUpdate {
  id: string
  experiment_id: string
  round_id: string
  client_id: string
  sample_count: number
  weights: number[]
  bias: number
  training_loss: number | null
  training_accuracy: number | null
  submitted_at: string
}

export interface SecureUpdateMetadata {
  id: string
  experiment_id: string
  round_id: string
  client_id: string
  sample_count: number
  training_loss: number | null
  training_accuracy: number | null
  submitted_at: string
}

export type PublicModelUpdate =
  | LocalModelUpdate
  | SecureUpdateMetadata

export interface UpdateSubmissionResult {
  update: PublicModelUpdate
  training_round: TrainingRound
}

export interface ClientReadiness {
  experiment_id: string
  total_clients: number
  connected_clients: number
  ready_clients: number
  minimum_clients: number
  minimum_reached: boolean
}

export class PrivateMeshApiError extends Error {
  readonly status: number
  readonly detail: string

  constructor(
    status: number,
    detail: string,
  ) {
    super(
      `PrivateMesh API request failed (${status}): ${detail}`,
    )

    this.name = 'PrivateMeshApiError'
    this.status = status
    this.detail = detail
  }
}

function normalizeBaseUrl(
  baseUrl?: string,
): string {
  return (baseUrl ?? '').replace(/\/+$/, '')
}

async function request<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(
    `${normalizeBaseUrl(baseUrl)}${path}`,
    {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.body
          ? {
              'Content-Type':
                'application/json',
            }
          : {}),
        ...init?.headers,
      },
    },
  )

  if (!response.ok) {
    let detail =
      response.statusText ||
      'Unknown API error'

    try {
      const body =
        (await response.json()) as {
          detail?: unknown
        }

      if (
        typeof body.detail === 'string'
      ) {
        detail = body.detail
      }
    } catch {
      // Preserve the HTTP status text when
      // the response is not JSON.
    }

    throw new PrivateMeshApiError(
      response.status,
      detail,
    )
  }

  return (await response.json()) as T
}

export class PrivateMeshClient {
  readonly baseUrl: string

  constructor(baseUrl?: string) {
    this.baseUrl = normalizeBaseUrl(
      baseUrl,
    )
  }

  createExperiment(
    input: CreateExperimentInput,
  ): Promise<Experiment> {
    return request(
      this.baseUrl,
      '/api/v1/experiments',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    )
  }

  listExperiments(): Promise<Experiment[]> {
    return request(
      this.baseUrl,
      '/api/v1/experiments',
    )
  }

  startExperiment(
    experimentId: string,
  ): Promise<Experiment> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}/start`,
      {
        method: 'POST',
      },
    )
  }

  failExperiment(
    experimentId: string,
  ): Promise<Experiment> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}/fail`,
      {
        method: 'POST',
      },
    )
  }

  getExperiment(
    experimentId: string,
  ): Promise<Experiment> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}`,
    )
  }

  registerClient(
    experimentId: string,
    input: RegisterClientInput,
  ): Promise<FederatedClient> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}/clients`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    )
  }

  markReady(
    experimentId: string,
    clientId: string,
  ): Promise<FederatedClient> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}` +
        `/clients/${clientId}/ready`,
      {
        method: 'POST',
      },
    )
  }

  listClients(
    experimentId: string,
  ): Promise<FederatedClient[]> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}/clients`,
    )
  }

  getReadiness(
    experimentId: string,
  ): Promise<ClientReadiness> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}` +
        '/clients/readiness',
    )
  }

  startRound(
    experimentId: string,
  ): Promise<TrainingRound> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}/rounds`,
      {
        method: 'POST',
      },
    )
  }

  listRounds(
    experimentId: string,
  ): Promise<TrainingRound[]> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}/rounds`,
    )
  }

  getRound(
    experimentId: string,
    roundId: string,
  ): Promise<TrainingRound> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}` +
        `/rounds/${roundId}`,
    )
  }

  listUpdates(
    experimentId: string,
    roundId: string,
  ): Promise<PublicModelUpdate[]> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}` +
        `/rounds/${roundId}/updates`,
    )
  }

  submitUpdate(
    experimentId: string,
    roundId: string,
    clientId: string,
    payload: FederatedUpdatePayload,
  ): Promise<UpdateSubmissionResult> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}` +
        `/rounds/${roundId}` +
        `/clients/${clientId}/updates`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    )
  }

  aggregateRound(
    experimentId: string,
    roundId: string,
  ): Promise<AggregatedModel> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}` +
        `/rounds/${roundId}/aggregate`,
      {
        method: 'POST',
      },
    )
  }

  getAggregate(
    experimentId: string,
    roundId: string,
  ): Promise<AggregatedModel> {
    return request(
      this.baseUrl,
      `/api/v1/experiments/${experimentId}` +
        `/rounds/${roundId}/aggregate`,
    )
  }
}
