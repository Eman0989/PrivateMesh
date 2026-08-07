import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  parametersFromGlobalModel,
  trainFederatedRound,
} from './federatedRound'
import { generateFraudDataset } from './fraudDataset'
import { FRAUD_FEATURE_COUNT } from './types'

describe('federated round training', () => {
  it('converts a backend global model into local parameters', () => {
    const weights = Array.from(
      { length: FRAUD_FEATURE_COUNT },
      (_, index) => index / 100,
    )

    const parameters =
      parametersFromGlobalModel({
        weights,
        bias: 0.15,
      })

    expect(parameters.weights).toEqual(weights)
    expect(parameters.bias).toBe(0.15)

    weights[0] = 99

    expect(parameters.weights[0]).toBe(0)
  })

  it('rejects incompatible global model dimensions', () => {
    expect(() =>
      parametersFromGlobalModel({
        weights: [0.1, 0.2],
        bias: 0,
      }),
    ).toThrow('Expected 12 global weights')
  })

  it('trains from a global model and returns an API-ready update', async () => {
    const dataset =
      generateFraudDataset({
        institution: 'meridian',
        size: 128,
        seed: 2027,
      })

    const globalModel = {
      weights: Array.from(
        { length: FRAUD_FEATURE_COUNT },
        () => 0.1,
      ),
      bias: -0.1,
    }

    const update =
      await trainFederatedRound(
        dataset,
        globalModel,
        {
          epochs: 1,
          batchSize: 32,
          learningRate: 0.001,
          shuffle: false,
        },
      )

    expect(update.sample_count).toBe(128)

    expect(update.weights).toHaveLength(
      FRAUD_FEATURE_COUNT,
    )

    expect(
      update.weights.every(Number.isFinite),
    ).toBe(true)

    expect(Number.isFinite(update.bias)).toBe(
      true,
    )

    expect(
      Number.isFinite(update.training_loss),
    ).toBe(true)

    expect(
      update.training_accuracy,
    ).toBeGreaterThanOrEqual(0)

    expect(
      update.training_accuracy,
    ).toBeLessThanOrEqual(1)
  })
})
