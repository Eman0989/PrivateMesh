import { describe, expect, it } from "vitest";

import {
  estimateSingleReleaseEpsilon,
  privatizeFederatedUpdate,
  type DifferentialPrivacyConfig,
} from "./differentialPrivacy";

const baseConfig: DifferentialPrivacyConfig = {
  enabled: true,
  clippingNorm: 2,
  noiseMultiplier: 0,
  delta: 1e-5,
};

function makeUpdate() {
  return {
    sample_count: 100,
    weights: [3, 4],
    bias: 0,
    training_loss: 0.3,
    training_accuracy: 0.9,
  };
}

describe("differential privacy", () => {
  it("leaves a disabled update unchanged without sharing weight storage", () => {
    const update = makeUpdate();

    const result = privatizeFederatedUpdate(update, {
      ...baseConfig,
      enabled: false,
    });

    expect(result.update).toEqual(update);

    expect(result.update.weights).not.toBe(update.weights);

    expect(result.diagnostics.enabled).toBe(false);
  });

  it("clips the local model delta to the configured L2 norm", () => {
    const result = privatizeFederatedUpdate(makeUpdate(), baseConfig);

    expect(result.diagnostics.originalDeltaNorm).toBeCloseTo(5);

    expect(result.diagnostics.clippedDeltaNorm).toBeCloseTo(2);

    expect(result.diagnostics.clipScale).toBeCloseTo(0.4);

    expect(result.update.weights[0]).toBeCloseTo(1.2);

    expect(result.update.weights[1]).toBeCloseTo(1.6);
  });

  it("clips relative to the previous global model", () => {
    const result = privatizeFederatedUpdate(
      {
        ...makeUpdate(),
        weights: [4, 5],
      },
      baseConfig,
      {
        weights: [1, 1],
        bias: 0,
      },
    );

    expect(result.diagnostics.originalDeltaNorm).toBeCloseTo(5);

    expect(result.update.weights[0]).toBeCloseTo(2.2);

    expect(result.update.weights[1]).toBeCloseTo(2.6);
  });

  it("adds Gaussian noise after clipping", () => {
    const result = privatizeFederatedUpdate(
      {
        ...makeUpdate(),
        weights: [0, 0],
      },
      {
        ...baseConfig,
        noiseMultiplier: 0.5,
      },
      null,
      () => 1,
    );

    expect(result.diagnostics.noiseStdDev).toBeCloseTo(1);

    expect(result.update.weights).toEqual([1, 1]);

    expect(result.update.bias).toBeCloseTo(1);
  });

  it("preserves training metadata", () => {
    const update = makeUpdate();

    const result = privatizeFederatedUpdate(update, baseConfig);

    expect(result.update.sample_count).toBe(update.sample_count);

    expect(result.update.training_loss).toBe(update.training_loss);

    expect(result.update.training_accuracy).toBe(update.training_accuracy);
  });

  it("rejects invalid privacy settings", () => {
    expect(() =>
      privatizeFederatedUpdate(makeUpdate(), {
        ...baseConfig,
        clippingNorm: 0,
      }),
    ).toThrow("clippingNorm");

    expect(() =>
      privatizeFederatedUpdate(makeUpdate(), {
        ...baseConfig,
        noiseMultiplier: -1,
      }),
    ).toThrow("noiseMultiplier");

    expect(() =>
      privatizeFederatedUpdate(makeUpdate(), {
        ...baseConfig,
        delta: 1,
      }),
    ).toThrow("delta");
  });

  it("provides an educational epsilon estimate when noise is enabled", () => {
    const epsilon = estimateSingleReleaseEpsilon({
      ...baseConfig,
      noiseMultiplier: 1,
    });

    expect(epsilon).not.toBeNull();

    expect(epsilon ?? 0).toBeGreaterThan(0);
  });

  it("does not claim an epsilon estimate for clipping-only mode", () => {
    expect(estimateSingleReleaseEpsilon(baseConfig)).toBeNull();
  });
});
