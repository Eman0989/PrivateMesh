/// <reference types="node" />

import { describe, expect, it } from "vitest";

import { PrivateMeshClient } from "../api/privateMeshClient";

import { runAttackDefenseComparison } from "./attackDefenseComparison";

const runIntegration =
  process.env.PRIVATEMESH_INTEGRATION === "1" ? describe : describe.skip;

runIntegration("attack-defense comparison integration", () => {
  it("compares poisoned global-model drift across all aggregation strategies", async () => {
    const api = new PrivateMeshClient("http://127.0.0.1:8000");

    const result = await runAttackDefenseComparison(api, {
      rounds: 2,
      datasetSize: 64,
      localEpochs: 1,
      learningRate: 0.01,
      experimentNamePrefix: "Live attack-defense comparison",
      attack: {
        institution: "nova",
        attack: {
          type: "scale",
          factor: 20,
        },
      },
    });

    expect(result.attack.institution).toBe("nova");

    expect(result.attack.attack).toEqual({
      type: "scale",
      factor: 20,
    });

    expect(result.strategies.map(({ strategy }) => strategy)).toEqual([
      "fedavg",
      "coordinate_median",
      "trimmed_mean",
    ]);

    for (const comparison of result.strategies) {
      expect(comparison.cleanFinalRound.aggregationStrategy).toBe(
        comparison.strategy,
      );

      expect(comparison.attackedFinalRound.aggregationStrategy).toBe(
        comparison.strategy,
      );

      expect(comparison.cleanFinalRound.weights).toHaveLength(12);

      expect(comparison.attackedFinalRound.weights).toHaveLength(12);

      expect(Number.isFinite(comparison.parameterDivergence.l2Distance)).toBe(
        true,
      );

      expect(comparison.parameterDivergence.l2Distance).toBeGreaterThanOrEqual(
        0,
      );

      expect(
        Number.isFinite(comparison.parameterDivergence.meanAbsoluteDelta),
      ).toBe(true);

      expect(
        Number.isFinite(comparison.parameterDivergence.maxAbsoluteDelta),
      ).toBe(true);
    }

    const fedAvg = result.strategies.find(
      ({ strategy }) => strategy === "fedavg",
    );

    expect(fedAvg).toBeDefined();

    expect(fedAvg?.parameterDivergence.l2Distance).toBeGreaterThan(0);

    const coordinateMedian = result.strategies.find(
      ({ strategy }) => strategy === "coordinate_median",
    );

    const trimmedMean = result.strategies.find(
      ({ strategy }) => strategy === "trimmed_mean",
    );

    expect(coordinateMedian).toBeDefined();

    expect(trimmedMean).toBeDefined();

    expect(coordinateMedian!.parameterDivergence.l2Distance).toBeLessThan(
      fedAvg!.parameterDivergence.l2Distance * 0.01,
    );

    expect(trimmedMean!.parameterDivergence.l2Distance).toBeLessThan(
      fedAvg!.parameterDivergence.l2Distance * 0.01,
    );

    expect(coordinateMedian!.driftReductionVsFedAvgPercent).toBeGreaterThan(99);

    expect(trimmedMean!.driftReductionVsFedAvgPercent).toBeGreaterThan(99);

    console.log(
      JSON.stringify(
        {
          attack: result.attack,

          strategies: result.strategies.map((comparison) => ({
            strategy: comparison.strategy,

            cleanExperiment: comparison.cleanExperimentId,

            attackedExperiment: comparison.attackedExperimentId,

            l2Drift: comparison.parameterDivergence.l2Distance,

            meanAbsoluteDelta: comparison.parameterDivergence.meanAbsoluteDelta,

            maxAbsoluteDelta: comparison.parameterDivergence.maxAbsoluteDelta,

            driftReductionVsFedAvgPercent:
              comparison.driftReductionVsFedAvgPercent,
          })),
        },
        null,
        2,
      ),
    );
  }, 30_000);
});
