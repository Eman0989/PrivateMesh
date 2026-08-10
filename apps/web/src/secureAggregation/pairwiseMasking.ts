import type { FederatedUpdatePayload } from "../ml/federationUpdate";

export interface WeightedModelMask {
  weights: number[];
  bias: number;
}

export type SecureAggregationRandomSource = () => number;

function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new Error(`${name} must be finite.`);
  }
}

function assertDimension(modelDimension: number): void {
  if (!Number.isInteger(modelDimension) || modelDimension <= 0) {
    throw new Error("modelDimension must be a positive integer.");
  }
}

function assertRandomUnit(value: number): void {
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new Error(
      "Secure aggregation random source must return a value in [0, 1).",
    );
  }
}

function cryptographicRandomUnit(): number {
  if (
    typeof globalThis.crypto === "undefined" ||
    typeof globalThis.crypto.getRandomValues !== "function"
  ) {
    throw new Error(
      "Cryptographic randomness is unavailable for secure aggregation masking.",
    );
  }

  const buffer = new Uint32Array(1);

  globalThis.crypto.getRandomValues(buffer);

  return (buffer[0] ?? 0) / 4_294_967_296;
}

function randomMaskValue(
  maskScale: number,
  randomSource: SecureAggregationRandomSource,
): number {
  const value = randomSource();

  assertRandomUnit(value);

  return (value * 2 - 1) * maskScale;
}

/**
 * Build pairwise additive masks in sample-weighted contribution space.
 *
 * For every participant pair, one client receives +mask and the other
 * receives -mask. Therefore the sum of all returned masks is zero.
 *
 * This is an educational browser-simulation primitive. A production
 * secure-aggregation protocol would establish pairwise secrets between
 * independent clients, authenticate peers, and recover safely from
 * participant dropouts.
 */
export function createPairwiseWeightedMasks(
  participantIds: readonly string[],
  modelDimension: number,
  maskScale = 1,
  randomSource: SecureAggregationRandomSource = cryptographicRandomUnit,
): Map<string, WeightedModelMask> {
  assertDimension(modelDimension);
  assertFinite(maskScale, "maskScale");

  if (maskScale <= 0) {
    throw new Error("maskScale must be greater than 0.");
  }

  if (participantIds.length < 2) {
    throw new Error("Secure aggregation requires at least two participants.");
  }

  const uniqueIds = new Set(participantIds);

  if (uniqueIds.size !== participantIds.length) {
    throw new Error(
      "Secure aggregation participant identifiers must be unique.",
    );
  }

  if (participantIds.some((participantId) => participantId.length === 0)) {
    throw new Error(
      "Secure aggregation participant identifiers cannot be empty.",
    );
  }

  const orderedIds = [...participantIds].sort();

  const masks = new Map<string, WeightedModelMask>(
    orderedIds.map((participantId) => [
      participantId,
      {
        weights: Array.from({ length: modelDimension }, () => 0),
        bias: 0,
      },
    ]),
  );

  for (let leftIndex = 0; leftIndex < orderedIds.length; leftIndex += 1) {
    for (
      let rightIndex = leftIndex + 1;
      rightIndex < orderedIds.length;
      rightIndex += 1
    ) {
      const leftId = orderedIds[leftIndex];
      const rightId = orderedIds[rightIndex];

      if (leftId === undefined || rightId === undefined) {
        throw new Error(
          "Secure aggregation participant pair could not be resolved.",
        );
      }

      const leftMask = masks.get(leftId);
      const rightMask = masks.get(rightId);

      if (!leftMask || !rightMask) {
        throw new Error(
          "Secure aggregation participant mask could not be resolved.",
        );
      }

      for (
        let weightIndex = 0;
        weightIndex < modelDimension;
        weightIndex += 1
      ) {
        const pairMask = randomMaskValue(maskScale, randomSource);

        leftMask.weights[weightIndex] += pairMask;
        rightMask.weights[weightIndex] -= pairMask;
      }

      const pairBiasMask = randomMaskValue(maskScale, randomSource);

      leftMask.bias += pairBiasMask;
      rightMask.bias -= pairBiasMask;
    }
  }

  return masks;
}

/**
 * Apply a zero-sum weighted mask while preserving ordinary server FedAvg.
 *
 * The mask is defined in weighted-contribution space. Dividing by this
 * client's sample count before submission means the existing server-side
 * sample weighting reconstructs the weighted mask:
 *
 * sampleCount * (parameter + mask / sampleCount)
 *   = sampleCount * parameter + mask
 *
 * Pairwise masks cancel only after contributions are summed.
 */
export function applyFedAvgWeightedMask(
  update: FederatedUpdatePayload,
  mask: WeightedModelMask,
): FederatedUpdatePayload {
  if (!Number.isInteger(update.sample_count) || update.sample_count <= 0) {
    throw new Error(
      "Secure aggregation requires a positive integer sample count.",
    );
  }

  if (update.weights.length !== mask.weights.length) {
    throw new Error(
      "Secure aggregation mask dimension must match the model update.",
    );
  }

  update.weights.forEach((weight, index) => {
    assertFinite(weight, `update.weights[${index}]`);
  });

  mask.weights.forEach((weight, index) => {
    assertFinite(weight, `mask.weights[${index}]`);
  });

  assertFinite(update.bias, "update.bias");
  assertFinite(mask.bias, "mask.bias");

  const weights = update.weights.map(
    (weight, index) =>
      weight + (mask.weights[index] ?? 0) / update.sample_count,
  );

  const bias = update.bias + mask.bias / update.sample_count;

  weights.forEach((weight, index) => {
    assertFinite(weight, `masked.weights[${index}]`);
  });

  assertFinite(bias, "masked.bias");

  return {
    ...update,
    weights,
    bias,
  };
}
