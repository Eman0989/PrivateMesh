import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  toFederatedUpdatePayload,
} from './federationUpdate'

describe('federated update serialization', () => {
  it('matches the PrivateMesh backend contract', () => {
    const payload =
      toFederatedUpdatePayload({
        sampleCount: 1200,
        weights: [0.1, 0.2, 0.3],
        bias: 0.04,
        trainingLoss: 0.31,
        trainingAccuracy: 0.88,
      })

    expect(payload).toEqual({
      sample_count: 1200,
      weights: [0.1, 0.2, 0.3],
      bias: 0.04,
      training_loss: 0.31,
      training_accuracy: 0.88,
    })
  })

  it('copies model weights before serialization', () => {
    const weights = [0.1, 0.2]

    const payload =
      toFederatedUpdatePayload({
        sampleCount: 2,
        weights,
        bias: 0,
        trainingLoss: 0.5,
        trainingAccuracy: 0.5,
      })

    weights[0] = 99

    expect(payload.weights[0]).toBe(0.1)
  })
})
