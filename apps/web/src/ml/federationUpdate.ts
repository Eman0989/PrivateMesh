import type {
  LocalTrainingResult,
} from './logisticRegression'

export interface FederatedUpdatePayload {
  sample_count: number
  weights: number[]
  bias: number
  training_loss: number
  training_accuracy: number
}

export function toFederatedUpdatePayload(
  result: LocalTrainingResult,
): FederatedUpdatePayload {
  return {
    sample_count: result.sampleCount,
    weights: [...result.weights],
    bias: result.bias,
    training_loss: result.trainingLoss,
    training_accuracy:
      result.trainingAccuracy,
  }
}
