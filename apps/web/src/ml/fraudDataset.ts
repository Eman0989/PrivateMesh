import {
  clamp,
  createSeededRandom,
  randomBoolean,
  randomNormal,
} from './random'
import { INSTITUTION_PROFILES } from './profiles'

import {
  FRAUD_FEATURE_COUNT,
  type FraudDataset,
  type FraudLabel,
  type FraudTransaction,
  type InstitutionProfileName,
} from './types'

export interface GenerateFraudDatasetOptions {
  institution: InstitutionProfileName
  size: number
  seed: number
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value))
}

function generateTransaction(
  institution: InstitutionProfileName,
  random: ReturnType<typeof createSeededRandom>,
): FraudTransaction {
  const profile = INSTITUTION_PROFILES[institution]

  const rawAmount = Math.max(
    1,
    Math.exp(4.1 + randomNormal(random) * 1.05) *
      profile.amountMultiplier,
  )

  const hour = Math.floor(random() * 24)

  const international = randomBoolean(
    random,
    profile.internationalRate,
  )

  const cardPresent = randomBoolean(
    random,
    profile.cardPresentRate,
  )

  const deviceRisk = clamp(
    random() * 0.65 +
      international * 0.12 +
      (1 - cardPresent) * 0.08,
    0,
    1,
  )

  const merchantRisk = clamp(
    random() * 0.5 +
      randomBoolean(
        random,
        profile.highRiskMerchantRate,
      ) *
        0.5,
    0,
    1,
  )

  const accountAgeDays = Math.floor(
    Math.pow(random(), 0.45) * 3650,
  )

  const transactionsLastHour = Math.min(
    30,
    Math.floor(
      random() *
        8 *
        profile.velocityMultiplier +
        randomBoolean(random, 0.05) * 12,
    ),
  )

  const distanceFromHomeKm = Math.max(
    0,
    Math.exp(
      2.2 +
        randomNormal(random) * 1.15 +
        international * 1.1,
    ),
  )

  const previousDeclines = Math.min(
    10,
    Math.floor(
      random() * 2 +
        randomBoolean(random, 0.08) * 5,
    ),
  )

  const newDevice = randomBoolean(
    random,
    profile.newDeviceRate,
  )

  const expectedAmount =
    90 * profile.amountMultiplier

  const amountDeviation = clamp(
    Math.abs(rawAmount - expectedAmount) /
      Math.max(expectedAmount, 1),
    0,
    10,
  )

  const nightTransaction =
    hour <= 5 || hour >= 23 ? 1 : 0

  const fraudScore =
    -5.7 +
    Math.log1p(rawAmount) * 0.18 +
    international * 0.8 +
    (1 - cardPresent) * 0.45 +
    deviceRisk * 1.25 +
    merchantRisk * 1.35 +
    (accountAgeDays < 45 ? 0.7 : 0) +
    transactionsLastHour * 0.075 +
    Math.log1p(distanceFromHomeKm) * 0.12 +
    previousDeclines * 0.23 +
    newDevice * 0.7 +
    amountDeviation * 0.1 +
    nightTransaction * 0.4

  const fraudProbability = clamp(
    sigmoid(fraudScore),
    0.001,
    0.95,
  )

  const label: FraudLabel =
    random() < fraudProbability ? 1 : 0

  const features = [
    clamp(Math.log1p(rawAmount) / 10, 0, 1),
    hour / 23,
    international,
    cardPresent,
    deviceRisk,
    merchantRisk,
    clamp(accountAgeDays / 3650, 0, 1),
    clamp(transactionsLastHour / 30, 0, 1),
    clamp(Math.log1p(distanceFromHomeKm) / 10, 0, 1),
    previousDeclines / 10,
    newDevice,
    amountDeviation / 10,
  ]

  if (features.length !== FRAUD_FEATURE_COUNT) {
    throw new Error(
      `Expected ${FRAUD_FEATURE_COUNT} features, ` +
        `received ${features.length}.`,
    )
  }

  return {
    features,
    label,
  }
}

export function generateFraudDataset(
  options: GenerateFraudDatasetOptions,
): FraudDataset {
  const {
    institution,
    size,
    seed,
  } = options

  if (!Number.isInteger(size) || size < 1) {
    throw new Error(
      'Dataset size must be a positive integer.',
    )
  }

  if (!Number.isInteger(seed)) {
    throw new Error(
      'Dataset seed must be an integer.',
    )
  }

  const random = createSeededRandom(seed)

  const transactions = Array.from(
    { length: size },
    () => generateTransaction(institution, random),
  )

  const fraudCount = transactions.reduce(
    (count, transaction) =>
      count + transaction.label,
    0,
  )

  const legitimateCount =
    transactions.length - fraudCount

  return {
    institution,
    seed,
    featureCount: FRAUD_FEATURE_COUNT,
    transactions,
    fraudCount,
    legitimateCount,
    fraudRate: fraudCount / transactions.length,
  }
}
