import type {
  InstitutionProfile,
  InstitutionProfileName,
} from './types'

export const INSTITUTION_PROFILES: Record<
  InstitutionProfileName,
  InstitutionProfile
> = {
  northstar: {
    name: 'northstar',
    internationalRate: 0.08,
    cardPresentRate: 0.82,
    highRiskMerchantRate: 0.05,
    newDeviceRate: 0.07,
    amountMultiplier: 0.85,
    velocityMultiplier: 0.8,
  },

  atlas: {
    name: 'atlas',
    internationalRate: 0.38,
    cardPresentRate: 0.42,
    highRiskMerchantRate: 0.11,
    newDeviceRate: 0.15,
    amountMultiplier: 1.25,
    velocityMultiplier: 1.1,
  },

  meridian: {
    name: 'meridian',
    internationalRate: 0.16,
    cardPresentRate: 0.67,
    highRiskMerchantRate: 0.08,
    newDeviceRate: 0.1,
    amountMultiplier: 1.0,
    velocityMultiplier: 1.35,
  },

  nova: {
    name: 'nova',
    internationalRate: 0.24,
    cardPresentRate: 0.31,
    highRiskMerchantRate: 0.16,
    newDeviceRate: 0.22,
    amountMultiplier: 0.7,
    velocityMultiplier: 1.6,
  },
}
