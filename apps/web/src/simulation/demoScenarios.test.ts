import { describe, expect, it } from "vitest";

import {
  DEMO_INSTITUTIONS,
  DEMO_SCENARIOS,
  getDemoScenario,
  type DemoScenarioId,
} from "./demoScenarios";

function simulation(
  id: Exclude<DemoScenarioId, "robust_defense_benchmark">,
) {
  const scenario = getDemoScenario(id);

  if (scenario.kind !== "simulation") {
    throw new Error(`${id} must be a simulation scenario.`);
  }

  return scenario;
}

describe("demo scenarios", () => {
  it("exposes four deterministic presets in presentation order", () => {
    expect(DEMO_SCENARIOS.map(({ id }) => id)).toEqual([
      "clean_federation",
      "poisoning_attack",
      "robust_defense_benchmark",
      "privacy_preserving_federation",
    ]);

    expect(DEMO_INSTITUTIONS).toEqual([
      "northstar",
      "atlas",
      "meridian",
      "nova",
    ]);
  });

  it("defines a clean four-bank FedAvg baseline", () => {
    const scenario = simulation("clean_federation");

    expect(scenario.options).toMatchObject({
      rounds: 3,
      datasetSize: 256,
      localEpochs: 1,
      learningRate: 0.01,
      aggregationStrategy: "fedavg",
      institutions: DEMO_INSTITUTIONS,
    });

    expect(scenario.options.attack).toBeUndefined();
    expect(scenario.options.privacy).toBeUndefined();
    expect(scenario.options.secureAggregation).toBeUndefined();
  });

  it("defines the Nova x20 poisoning attack against FedAvg", () => {
    const scenario = simulation("poisoning_attack");

    expect(scenario.options.aggregationStrategy).toBe("fedavg");
    expect(scenario.options.attack).toEqual({
      institution: "nova",
      attack: {
        type: "scale",
        factor: 20,
      },
    });
  });

  it("defines the robust comparison with the existing attack baseline", () => {
    const scenario = getDemoScenario("robust_defense_benchmark");

    expect(scenario.kind).toBe("comparison");

    if (scenario.kind !== "comparison") {
      throw new Error("Robust defence benchmark must be a comparison.");
    }

    expect(scenario.options).toMatchObject({
      rounds: 2,
      datasetSize: 64,
      localEpochs: 1,
      learningRate: 0.01,
      institutions: DEMO_INSTITUTIONS,
      attack: {
        institution: "nova",
        attack: {
          type: "scale",
          factor: 20,
        },
      },
    });
  });

  it("uses the approved DP and secure-aggregation defaults", () => {
    const scenario = simulation("privacy_preserving_federation");

    expect(scenario.options.aggregationStrategy).toBe("fedavg");
    expect(scenario.options.privacy).toEqual({
      enabled: true,
      clippingNorm: 1,
      noiseMultiplier: 0.8,
      delta: 1e-5,
    });
    expect(scenario.options.secureAggregation).toEqual({
      enabled: true,
      maskScale: 1,
    });
  });

  it("rejects unknown scenario identifiers", () => {
    expect(() =>
      getDemoScenario("missing" as DemoScenarioId),
    ).toThrow("Unknown PrivateMesh demo scenario");
  });
});
