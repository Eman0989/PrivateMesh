import type {
  FederatedClient,
  PrivateMeshClient,
  TrainingRound,
} from '../api/privateMeshClient'

import type {
  FraudDataset,
} from '../ml/types'

import {
  BrowserFederationParticipant,
  type ExecuteRoundResult,
} from './browserParticipant'

export interface BrowserEnrollmentInput {
  clientKey: string
  displayName: string
  organization: string
}

export interface BrowserEnrollment {
  client: FederatedClient
  participant: BrowserFederationParticipant
}

export async function enrollBrowserParticipant(
  api: PrivateMeshClient,
  experimentId: string,
  dataset: FraudDataset,
  input: BrowserEnrollmentInput,
): Promise<BrowserEnrollment> {
  const registeredClient =
    await api.registerClient(
      experimentId,
      {
        client_key: input.clientKey,
        display_name: input.displayName,
        organization: input.organization,
        device_type: 'browser',
        dataset_size:
          dataset.transactions.length,
        feature_count:
          dataset.featureCount,
      },
    )

  const readyClient =
    await api.markReady(
      experimentId,
      registeredClient.id,
    )

  const participant =
    new BrowserFederationParticipant(
      api,
      experimentId,
      readyClient,
      dataset,
    )

  return {
    client: readyClient,
    participant,
  }
}

export async function findSelectedRound(
  api: PrivateMeshClient,
  experimentId: string,
  clientId: string,
): Promise<TrainingRound | null> {
  const rounds =
    await api.listRounds(
      experimentId,
    )

  const selectedRounds =
    rounds.filter(
      (round) =>
        round.status ===
          'collecting_updates' &&
        round.participant_client_ids.includes(
          clientId,
        ),
    )

  if (selectedRounds.length === 0) {
    return null
  }

  return selectedRounds.reduce(
    (latest, candidate) =>
      candidate.round_number >
      latest.round_number
        ? candidate
        : latest,
  )
}

export async function executeSelectedRound(
  participant: BrowserFederationParticipant,
): Promise<ExecuteRoundResult | null> {
  const round =
    await findSelectedRound(
      participant.api,
      participant.experimentId,
      participant.client.id,
    )

  if (!round) {
    return null
  }

  return participant.executeRound(
    round,
  )
}
