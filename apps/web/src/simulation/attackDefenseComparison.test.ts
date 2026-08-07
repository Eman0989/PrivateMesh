import { describe, expect, it } from "vitest";

import { calculateParameterDivergence } from "./attackDefenseComparison";

describe("attack-defense comparison", () => {
  it("measures global parameter drift including bias", () => {
    const result = calculateParameterDivergence(
      {
        weights: [1, 2],
        bias: 0,
      },
      {
        weights: [4, 6],
        bias: 12,
      },
    );

    expect(result.l2Distance).toBe(13);

    expect(result.meanAbsoluteDelta).toBeCloseTo(19 / 3);

    expect(result.maxAbsoluteDelta).toBe(12);
  });

  it("reports zero drift for identical global models", () => {
    const result = calculateParameterDivergence(
      {
        weights: [0.1, -0.2],
        bias: 0.05,
      },
      {
        weights: [0.1, -0.2],
        bias: 0.05,
      },
    );

    expect(result.l2Distance).toBe(0);

    expect(result.meanAbsoluteDelta).toBe(0);

    expect(result.maxAbsoluteDelta).toBe(0);
  });

  it("rejects mismatched model dimensions", () => {
    expect(() =>
      calculateParameterDivergence(
        {
          weights: [1, 2],
          bias: 0,
        },
        {
          weights: [1],
          bias: 0,
        },
      ),
    ).toThrow("matching dimensions");
  });
});
