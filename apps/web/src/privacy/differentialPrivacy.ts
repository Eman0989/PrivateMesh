import type { FederatedUpdatePayload } from "../ml/federationUpdate";

export interface DifferentialPrivacyConfig {
  enabled: boolean;
  clippingNorm: number;
  noiseMultiplier: number;
  delta: number;
}

export interface ModelReference {
  weights: readonly number[];
  bias: number;
}

export interface PrivacyDiagnostics {
  enabled: boolean;
  originalDeltaNorm: number;
  clippedDeltaNorm: number;
  clipScale: number;
  noiseStdDev: number;
  epsilonEstimate: number | null;
}

export interface PrivatizedUpdateResult {
  update: FederatedUpdatePayload;
  diagnostics: PrivacyDiagnostics;
}

export type GaussianNoiseSource = () => number;

function cloneUpdate(update: FederatedUpdatePayload): FederatedUpdatePayload {
  return {
    ...update,
    weights: [...update.weights],
  };
}

function assertFiniteParameters(
  weights: readonly number[],
  bias: number,
): void {
  if (
    !Number.isFinite(bias) ||
    weights.some((weight) => !Number.isFinite(weight))
  ) {
    throw new Error(
      "Differential privacy produced non-finite model parameters.",
    );
  }
}

function validateConfig(config: DifferentialPrivacyConfig): void {
  if (!Number.isFinite(config.clippingNorm) || config.clippingNorm <= 0) {
    throw new Error(
      "Differential privacy clippingNorm must be a finite number greater than 0.",
    );
  }

  if (!Number.isFinite(config.noiseMultiplier) || config.noiseMultiplier < 0) {
    throw new Error(
      "Differential privacy noiseMultiplier must be a finite number at least 0.",
    );
  }

  if (
    !Number.isFinite(config.delta) ||
    config.delta <= 0 ||
    config.delta >= 1
  ) {
    throw new Error("Differential privacy delta must be between 0 and 1.");
  }
}

function parameterNorm(weights: readonly number[], bias: number): number {
  const squaredWeights = weights.reduce(
    (total, weight) => total + weight * weight,
    0,
  );

  return Math.sqrt(squaredWeights + bias * bias);
}

function defaultGaussianNoise(): number {
  let first = 0;
  let second = 0;

  while (first === 0) {
    first = Math.random();
  }

  while (second === 0) {
    second = Math.random();
  }

  return Math.sqrt(-2 * Math.log(first)) * Math.cos(2 * Math.PI * second);
}

/**
 * Educational single-release estimate for the Gaussian mechanism.
 *
 * This is intentionally not presented as a production privacy
 * accountant. Full multi-round accounting is added separately.
 */
export function estimateSingleReleaseEpsilon(
  config: DifferentialPrivacyConfig,
): number | null {
  if (!config.enabled || config.noiseMultiplier <= 0) {
    return null;
  }

  validateConfig(config);

  /*
   * A clipped client delta lies inside an L2 ball of radius C.
   * Two possible client updates can therefore differ by at most
   * 2C. Noise standard deviation is sigma * C, leaving the ratio
   * 2 / sigma in this educational Gaussian estimate.
   */
  const sensitivityNoiseRatio = 2 / config.noiseMultiplier;

  return sensitivityNoiseRatio * Math.sqrt(2 * Math.log(1.25 / config.delta));
}

export function privatizeFederatedUpdate(
  update: FederatedUpdatePayload,
  config: DifferentialPrivacyConfig,
  reference: ModelReference | null = null,
  gaussianNoise: GaussianNoiseSource = defaultGaussianNoise,
): PrivatizedUpdateResult {
  if (!config.enabled) {
    return {
      update: cloneUpdate(update),
      diagnostics: {
        enabled: false,
        originalDeltaNorm: 0,
        clippedDeltaNorm: 0,
        clipScale: 1,
        noiseStdDev: 0,
        epsilonEstimate: null,
      },
    };
  }

  validateConfig(config);

  if (reference && reference.weights.length !== update.weights.length) {
    throw new Error(
      "Differential privacy reference model dimension does not match the local update.",
    );
  }

  const referenceWeights =
    reference?.weights ??
    Array.from({ length: update.weights.length }, () => 0);

  const referenceBias = reference?.bias ?? 0;

  const deltaWeights = update.weights.map(
    (weight, index) => weight - referenceWeights[index],
  );

  const deltaBias = update.bias - referenceBias;

  const originalDeltaNorm = parameterNorm(deltaWeights, deltaBias);

  const clipScale =
    originalDeltaNorm > config.clippingNorm
      ? config.clippingNorm / originalDeltaNorm
      : 1;

  const clippedWeights = deltaWeights.map((weight) => weight * clipScale);

  const clippedBias = deltaBias * clipScale;

  const clippedDeltaNorm = parameterNorm(clippedWeights, clippedBias);

  const noiseStdDev = config.clippingNorm * config.noiseMultiplier;

  const privateWeights = clippedWeights.map(
    (weight, index) =>
      referenceWeights[index] + weight + gaussianNoise() * noiseStdDev,
  );

  const privateBias =
    referenceBias + clippedBias + gaussianNoise() * noiseStdDev;

  assertFiniteParameters(privateWeights, privateBias);

  return {
    update: {
      ...update,
      weights: privateWeights,
      bias: privateBias,
    },
    diagnostics: {
      enabled: true,
      originalDeltaNorm,
      clippedDeltaNorm,
      clipScale,
      noiseStdDev,
      epsilonEstimate: estimateSingleReleaseEpsilon(config),
    },
  };
}
