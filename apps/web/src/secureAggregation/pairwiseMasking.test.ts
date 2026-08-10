import { describe, expect, it } from "vitest";

import type { FederatedUpdatePayload } from "../ml/federationUpdate";

import {
  applyFedAvgWeightedMask,
  createPairwiseWeightedMasks,
  type SecureAggregationRandomSource,
} from "./pairwiseMasking";

function sequenceRandom(
  values: readonly number[],
): SecureAggregationRandomSource {
  let index = 0;

  return () => {
    const value = values[index % values.length];

    index += 1;

    if (value === undefined) {
      throw new Error("Deterministic random sequence is empty.");
    }

    return value;
  };
}

function makeUpdate(
  sampleCount: number,
  weights: number[],
  bias: number,
): FederatedUpdatePayload {
  return {
    sample_count: sampleCount,
    weights,
    bias,
    training_loss: 0.4,
    training_accuracy: 0.8,
  };
}

function fedAvg(updates: readonly FederatedUpdatePayload[]): {
  weights: number[];
  bias: number;
} {
  const first = updates[0];

  if (!first) {
    throw new Error("FedAvg test helper requires updates.");
  }

  const totalSampleCount = updates.reduce(
    (total, update) => total + update.sample_count,
    0,
  );

  return {
    weights: first.weights.map(
      (_, weightIndex) =>
        updates.reduce(
          (total, update) =>
            total + update.weights[weightIndex] * update.sample_count,
          0,
        ) / totalSampleCount,
    ),
    bias:
      updates.reduce(
        (total, update) => total + update.bias * update.sample_count,
        0,
      ) / totalSampleCount,
  };
}

describe("pairwise secure aggregation masking", () => {
  it("creates masks whose weighted contributions sum to zero", () => {
    const masks = createPairwiseWeightedMasks(
      ["northstar", "atlas", "nova"],
      2,
      4,
      sequenceRandom([0.1, 0.9, 0.25, 0.7, 0.3, 0.8, 0.15, 0.6, 0.4]),
    );

    const totalWeights = [0, 1].map((weightIndex) =>
      [...masks.values()].reduce(
        (total, mask) => total + mask.weights[weightIndex],
        0,
      ),
    );

    const totalBias = [...masks.values()].reduce(
      (total, mask) => total + mask.bias,
      0,
    );

    expect(totalWeights[0]).toBeCloseTo(0, 12);
    expect(totalWeights[1]).toBeCloseTo(0, 12);
    expect(totalBias).toBeCloseTo(0, 12);
  });

  it("preserves FedAvg with unequal client sample counts", () => {
    const participantIds = ["northstar", "atlas", "nova"];

    const updates = [
      makeUpdate(1000, [1, 3], 0.1),
      makeUpdate(3000, [3, 1], 0.3),
      makeUpdate(2000, [2, 5], -0.2),
    ];

    const masks = createPairwiseWeightedMasks(
      participantIds,
      2,
      10,
      sequenceRandom([0.1, 0.9, 0.2, 0.8, 0.3, 0.7, 0.4, 0.6, 0.25]),
    );

    const maskedUpdates = updates.map((update, index) => {
      const participantId = participantIds[index];

      if (!participantId) {
        throw new Error("Test participant was not found.");
      }

      const mask = masks.get(participantId);

      if (!mask) {
        throw new Error("Test mask was not found.");
      }

      return applyFedAvgWeightedMask(update, mask);
    });

    const cleanAggregate = fedAvg(updates);
    const maskedAggregate = fedAvg(maskedUpdates);

    expect(maskedAggregate.weights[0]).toBeCloseTo(
      cleanAggregate.weights[0],
      12,
    );

    expect(maskedAggregate.weights[1]).toBeCloseTo(
      cleanAggregate.weights[1],
      12,
    );

    expect(maskedAggregate.bias).toBeCloseTo(cleanAggregate.bias, 12);
  });

  it("changes each submitted model without changing metadata", () => {
    const masks = createPairwiseWeightedMasks(
      ["northstar", "atlas"],
      2,
      10,
      sequenceRandom([0.75, 0.25, 0.9]),
    );

    const update = makeUpdate(256, [0.2, -0.4], 0.05);

    const mask = masks.get("northstar");

    if (!mask) {
      throw new Error("Northstar mask was not created.");
    }

    const masked = applyFedAvgWeightedMask(update, mask);

    expect(masked.weights).not.toEqual(update.weights);

    expect(masked.bias).not.toBe(update.bias);

    expect(masked.sample_count).toBe(update.sample_count);

    expect(masked.training_loss).toBe(update.training_loss);

    expect(masked.training_accuracy).toBe(update.training_accuracy);
  });

  it("applies the mask in weighted contribution space", () => {
    const update = makeUpdate(2000, [1.5], 0.25);

    const mask = {
      weights: [40],
      bias: -20,
    };

    const masked = applyFedAvgWeightedMask(update, mask);

    expect(
      masked.weights[0] * update.sample_count -
        update.weights[0] * update.sample_count,
    ).toBeCloseTo(40, 12);

    expect(
      masked.bias * update.sample_count - update.bias * update.sample_count,
    ).toBeCloseTo(-20, 12);
  });

  it("rejects duplicate participant identifiers", () => {
    expect(() => createPairwiseWeightedMasks(["atlas", "atlas"], 2)).toThrow(
      "must be unique",
    );
  });

  it("rejects mismatched mask dimensions", () => {
    expect(() =>
      applyFedAvgWeightedMask(makeUpdate(256, [0.1, 0.2], 0.05), {
        weights: [1],
        bias: 1,
      }),
    ).toThrow("dimension");
  });

  it("rejects invalid sample counts", () => {
    expect(() =>
      applyFedAvgWeightedMask(makeUpdate(0, [0.1], 0.05), {
        weights: [1],
        bias: 1,
      }),
    ).toThrow("positive integer sample count");
  });

  it("rejects invalid random-source output", () => {
    expect(() =>
      createPairwiseWeightedMasks(["northstar", "atlas"], 1, 1, () => 1),
    ).toThrow("value in [0, 1)");
  });
});
