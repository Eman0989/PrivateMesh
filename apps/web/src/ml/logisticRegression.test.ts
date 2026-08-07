import * as tf from '@tensorflow/tfjs'
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest'

import { generateFraudDataset } from './fraudDataset'
import {
  assignModelParameters,
  createLogisticRegressionModel,
  extractModelParameters,
  trainLocalModel,
} from './logisticRegression'
import { FRAUD_FEATURE_COUNT } from './types'

beforeAll(async () => {
  await tf.setBackend('cpu')
  await tf.ready()
})

afterAll(() => {
  tf.disposeVariables()
})

describe('logistic regression model', () => {
  it('creates a twelve-feature binary classifier', () => {
    const model =
      createLogisticRegressionModel()

    expect(model.inputs[0].shape).toEqual(
      [null, FRAUD_FEATURE_COUNT],
    )

    expect(model.outputs[0].shape).toEqual(
      [null, 1],
    )

    model.dispose()
  })

  it('contains twelve weights and one bias', async () => {
    const model =
      createLogisticRegressionModel()

    const parameters =
      await extractModelParameters(model)

    expect(parameters.weights).toHaveLength(
      FRAUD_FEATURE_COUNT,
    )

    expect(parameters.bias).toBe(0)

    model.dispose()
  })

  it('can import global federated parameters', async () => {
    const model =
      createLogisticRegressionModel()

    const weights = Array.from(
      { length: FRAUD_FEATURE_COUNT },
      (_, index) => index / 100,
    )

    assignModelParameters(model, {
      weights,
      bias: 0.25,
    })

    const extracted =
      await extractModelParameters(model)

    expect(extracted.weights).toEqual(
      expect.arrayContaining(
        weights.map((value) =>
          expect.closeTo(value, 5),
        ),
      ),
    )

    expect(extracted.bias).toBeCloseTo(
      0.25,
      5,
    )

    model.dispose()
  })

  it('rejects incompatible global weights', () => {
    const model =
      createLogisticRegressionModel()

    expect(() =>
      assignModelParameters(model, {
        weights: [1, 2, 3],
        bias: 0,
      }),
    ).toThrow('Expected 12 weights')

    model.dispose()
  })

  it('trains entirely from a local fraud dataset', async () => {
    const dataset =
      generateFraudDataset({
        institution: 'northstar',
        size: 256,
        seed: 2026,
      })

    const result =
      await trainLocalModel(dataset, {
        epochs: 3,
        batchSize: 32,
        learningRate: 0.03,
        shuffle: false,
      })

    expect(result.sampleCount).toBe(256)

    expect(result.weights).toHaveLength(
      FRAUD_FEATURE_COUNT,
    )

    expect(
      result.weights.every(Number.isFinite),
    ).toBe(true)

    expect(Number.isFinite(result.bias)).toBe(
      true,
    )

    expect(
      Number.isFinite(result.trainingLoss),
    ).toBe(true)

    expect(
      result.trainingAccuracy,
    ).toBeGreaterThanOrEqual(0)

    expect(
      result.trainingAccuracy,
    ).toBeLessThanOrEqual(1)
  })

  it('changes parameters during local training', async () => {
    const dataset =
      generateFraudDataset({
        institution: 'nova',
        size: 256,
        seed: 818,
      })

    const result =
      await trainLocalModel(dataset, {
        epochs: 2,
        batchSize: 32,
        learningRate: 0.05,
        shuffle: false,
      })

    const totalMagnitude =
      result.weights.reduce(
        (sum, weight) =>
          sum + Math.abs(weight),
        0,
      )

    expect(totalMagnitude).toBeGreaterThan(0)
  })
})

describe('federated initialization', () => {
  it('starts local training from supplied global parameters', async () => {
    const dataset =
      generateFraudDataset({
        institution: 'atlas',
        size: 128,
        seed: 707,
      })

    const globalWeights = Array.from(
      { length: FRAUD_FEATURE_COUNT },
      () => 0.4,
    )

    const result =
      await trainLocalModel(dataset, {
        epochs: 1,
        batchSize: 64,
        learningRate: 0.000001,
        shuffle: false,
        initialParameters: {
          weights: globalWeights,
          bias: 0.2,
        },
      })

    expect(result.weights[0]).toBeCloseTo(
      0.4,
      4,
    )

    expect(result.weights[11]).toBeCloseTo(
      0.4,
      4,
    )

    expect(result.bias).toBeCloseTo(
      0.2,
      4,
    )
  })
})
