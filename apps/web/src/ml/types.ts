export const FRAUD_FEATURE_COUNT = 12

export type FraudLabel = 0 | 1

export interface FraudTransaction {
  features: number[]
  label: FraudLabel
}

export interface FraudDataset {
  institution: InstitutionProfileName
  seed: number
  featureCount: number
  transactions: FraudTransaction[]
  fraudCount: number
  legitimateCount: number
  fraudRate: number
}

export type InstitutionProfileName =
  | 'northstar'
  | 'atlas'
  | 'meridian'
  | 'nova'

export interface InstitutionProfile {
  name: InstitutionProfileName
  internationalRate: number
  cardPresentRate: number
  highRiskMerchantRate: number
  newDeviceRate: number
  amountMultiplier: number
  velocityMultiplier: number
}
