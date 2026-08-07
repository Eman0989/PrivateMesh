import * as tf from '@tensorflow/tfjs'

import {
  FRAUD_FEATURE_COUNT,
  type FraudDataset,
} from './types'

export interface ModelParameters {
  weights: number[]
  bias: number
}

export interface LocalTrainingOptions {
  epochs?: number
  batchSize?: number
  learningRate?: number
  shuffle?: boolean
  initialParameters?: ModelParameters
}

export interface LocalTrainingResult {
  sampleCount: number
  weights: number[]
  bias: number
  trainingLoss: number
  trainingAccuracy: number
}

export function createLogisticRegressionModel(
  learningRate = 0.05,
): tf.Sequential {
  const model = tf.sequential()

  model.add(
    tf.layers.dense({
      units: 1,
      inputShape: [FRAUD_FEATURE_COUNT],
      activation: 'sigmoid',
      useBias: true,
      kernelInitializer: tf.initializers.zeros(),
      biasInitializer: tf.initializers.zeros(),
    }),
  )

  model.compile({
    optimizer: tf.train.adam(learningRate),
    loss: 'binaryCrossentropy',
    metrics: ['accuracy'],
  })

  return model
}

export function datasetToTensors(
  dataset: FraudDataset,
): {
  features: tf.Tensor2D
  labels: tf.Tensor2D
} {
  if (dataset.featureCount !== FRAUD_FEATURE_COUNT) {
    throw new Error(
      `Expected ${FRAUD_FEATURE_COUNT} features, ` +
        `received ${dataset.featureCount}.`,
    )
  }

  if (dataset.transactions.length === 0) {
    throw new Error(
      'Cannot train on an empty dataset.',
    )
  }

  const featureValues = dataset.transactions.map(
    (transaction) => transaction.features,
  )

  const labelValues = dataset.transactions.map(
    (transaction) => [transaction.label],
  )

  return {
    features: tf.tensor2d(
      featureValues,
      [
        dataset.transactions.length,
        FRAUD_FEATURE_COUNT,
      ],
      'float32',
    ),
    labels: tf.tensor2d(
      labelValues,
      [
        dataset.transactions.length,
        1,
      ],
      'float32',
    ),
  }
}

export async function extractModelParameters(
  model: tf.LayersModel,
): Promise<ModelParameters> {
  const layer = model.layers[0]

  if (!layer) {
    throw new Error(
      'The logistic regression model has no trainable layer.',
    )
  }

  const parameters = layer.getWeights()

  if (parameters.length !== 2) {
    throw new Error(
      'Expected a kernel and bias from the logistic regression model.',
    )
  }

  const [kernel, biasTensor] = parameters

  const kernelValues =
    Array.from(await kernel.data())

  const biasValues =
    Array.from(await biasTensor.data())

  if (
    kernelValues.length !== FRAUD_FEATURE_COUNT ||
    biasValues.length !== 1
  ) {
    throw new Error(
      'Unexpected logistic regression parameter dimensions.',
    )
  }

  return {
    weights: kernelValues,
    bias: biasValues[0],
  }
}

export function assignModelParameters(
  model: tf.LayersModel,
  parameters: ModelParameters,
): void {
  if (
    parameters.weights.length !==
    FRAUD_FEATURE_COUNT
  ) {
    throw new Error(
      `Expected ${FRAUD_FEATURE_COUNT} weights, ` +
        `received ${parameters.weights.length}.`,
    )
  }

  if (
    !Number.isFinite(parameters.bias) ||
    parameters.weights.some(
      (weight) => !Number.isFinite(weight),
    )
  ) {
    throw new Error(
      'Model parameters must contain only finite numbers.',
    )
  }

  const layer = model.layers[0]

  if (!layer) {
    throw new Error(
      'The logistic regression model has no trainable layer.',
    )
  }

  const kernel = tf.tensor2d(
    parameters.weights,
    [FRAUD_FEATURE_COUNT, 1],
    'float32',
  )

  const bias = tf.tensor1d(
    [parameters.bias],
    'float32',
  )

  try {
    layer.setWeights([kernel, bias])
  } finally {
    kernel.dispose()
    bias.dispose()
  }
}

function lastMetric(
  values: unknown,
  name: string,
): number {
  if (
    !Array.isArray(values) ||
    values.length === 0
  ) {
    throw new Error(
      `Training history did not contain ${name}.`,
    )
  }

  const value = Number(values.at(-1))

  if (!Number.isFinite(value)) {
    throw new Error(
      `Training produced an invalid ${name}.`,
    )
  }

  return value
}

export async function trainLocalModel(
  dataset: FraudDataset,
  options: LocalTrainingOptions = {},
): Promise<LocalTrainingResult> {
  const {
    epochs = 5,
    batchSize = 32,
    learningRate = 0.05,
    shuffle = true,
    initialParameters,
  } = options

  if (!Number.isInteger(epochs) || epochs < 1) {
    throw new Error(
      'Epoch count must be a positive integer.',
    )
  }

  if (
    !Number.isInteger(batchSize) ||
    batchSize < 1
  ) {
    throw new Error(
      'Batch size must be a positive integer.',
    )
  }

  if (
    !Number.isFinite(learningRate) ||
    learningRate <= 0
  ) {
    throw new Error(
      'Learning rate must be greater than zero.',
    )
  }

  await tf.ready()

  const model = createLogisticRegressionModel(
    learningRate,
  )

  if (initialParameters) {
    assignModelParameters(
      model,
      initialParameters,
    )
  }

  const {
    features,
    labels,
  } = datasetToTensors(dataset)

  try {
    const history = await model.fit(
      features,
      labels,
      {
        epochs,
        batchSize: Math.min(
          batchSize,
          dataset.transactions.length,
        ),
        shuffle,
        verbose: 0,
      },
    )

    const parameters =
      await extractModelParameters(model)

    const accuracyHistory =
      history.history.acc ??
      history.history.accuracy

    return {
      sampleCount: dataset.transactions.length,
      weights: parameters.weights,
      bias: parameters.bias,
      trainingLoss: lastMetric(
        history.history.loss,
        'loss',
      ),
      trainingAccuracy: lastMetric(
        accuracyHistory,
        'accuracy',
      ),
    }
  } finally {
    features.dispose()
    labels.dispose()
    model.dispose()
  }
}
