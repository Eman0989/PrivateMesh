import {
  toFederatedUpdatePayload,
  type FederatedUpdatePayload,
} from './federationUpdate'
import {
  trainLocalModel,
  type LocalTrainingOptions,
  type ModelParameters,
} from './logisticRegression'
import {
  FRAUD_FEATURE_COUNT,
  type FraudDataset,
} from './types'

export interface GlobalModelSnapshot {
  weights: number[]
  bias: number
}

export type FederatedTrainingOptions = Omit<
  LocalTrainingOptions,
  'initialParameters'
>

export function parametersFromGlobalModel(
  globalModel: GlobalModelSnapshot,
): ModelParameters {
  if (
    globalModel.weights.length !==
    FRAUD_FEATURE_COUNT
  ) {
    throw new Error(
      `Expected ${FRAUD_FEATURE_COUNT} global weights, ` +
        `received ${globalModel.weights.length}.`,
    )
  }

  if (
    !Number.isFinite(globalModel.bias) ||
    globalModel.weights.some(
      (weight) => !Number.isFinite(weight),
    )
  ) {
    throw new Error(
      'Global model parameters must contain only finite numbers.',
    )
  }

  return {
    weights: [...globalModel.weights],
    bias: globalModel.bias,
  }
}

export async function trainFederatedRound(
  dataset: FraudDataset,
  globalModel: GlobalModelSnapshot | null,
  options: FederatedTrainingOptions = {},
): Promise<FederatedUpdatePayload> {
  const initialParameters = globalModel
    ? parametersFromGlobalModel(globalModel)
    : undefined

  const result = await trainLocalModel(
    dataset,
    {
      ...options,
      initialParameters,
    },
  )

  return toFederatedUpdatePayload(result)
}
