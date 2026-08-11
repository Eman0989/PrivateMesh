import type { PrivateMeshClient } from "../api/privateMeshClient";
import type { InstitutionProfileName } from "../ml/types";

import type { AttackDefenseComparisonOptions } from "./attackDefenseComparison";
import type { MultiClientSimulationOptions } from "./multiClientSimulation";

export type DemoScenarioId =
  | "clean_federation"
  | "poisoning_attack"
  | "robust_defense_benchmark"
  | "privacy_preserving_federation";

export type DemoScenario =
  | {
      id: "clean_federation" | "poisoning_attack" | "privacy_preserving_federation";
      kind: "simulation";
      title: string;
      description: string;
      options: Readonly<Omit<MultiClientSimulationOptions, "onProgress">>;
    }
  | {
      id: "robust_defense_benchmark";
      kind: "comparison";
      title: string;
      description: string;
      options: Readonly<AttackDefenseComparisonOptions>;
    };

export const DEMO_INSTITUTIONS = [
  "northstar",
  "atlas",
  "meridian",
  "nova",
] as const satisfies readonly InstitutionProfileName[];

const NOVA_SCALE_ATTACK = {
  institution: "nova",
  attack: {
    type: "scale",
    factor: 20,
  },
} as const;

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: "clean_federation",
    kind: "simulation",
    title: "Clean Federation",
    description:
      "Four honest browser institutions train with FedAvg and no attack or privacy layer.",
    options: {
      rounds: 3,
      datasetSize: 256,
      localEpochs: 1,
      learningRate: 0.01,
      aggregationStrategy: "fedavg",
      institutions: DEMO_INSTITUTIONS,
      experimentName: "Demo · Clean federation",
    },
  },
  {
    id: "poisoning_attack",
    kind: "simulation",
    title: "Poisoning Attack",
    description:
      "Nova Bank scales its local model update by ×20 before FedAvg aggregation.",
    options: {
      rounds: 3,
      datasetSize: 256,
      localEpochs: 1,
      learningRate: 0.01,
      aggregationStrategy: "fedavg",
      institutions: DEMO_INSTITUTIONS,
      attack: NOVA_SCALE_ATTACK,
      experimentName: "Demo · Nova ×20 poisoning attack",
    },
  },
  {
    id: "robust_defense_benchmark",
    kind: "comparison",
    title: "Robust Defence Benchmark",
    description:
      "Runs clean and attacked experiments across FedAvg, Coordinate Median, and Trimmed Mean.",
    options: {
      rounds: 2,
      datasetSize: 64,
      localEpochs: 1,
      learningRate: 0.01,
      institutions: DEMO_INSTITUTIONS,
      attack: NOVA_SCALE_ATTACK,
      experimentNamePrefix: "Demo · Robust defence benchmark",
    },
  },
  {
    id: "privacy_preserving_federation",
    kind: "simulation",
    title: "Privacy-Preserving Federation",
    description:
      "Runs FedAvg with client-side differential privacy and educational pairwise masking.",
    options: {
      rounds: 3,
      datasetSize: 256,
      localEpochs: 1,
      learningRate: 0.01,
      aggregationStrategy: "fedavg",
      institutions: DEMO_INSTITUTIONS,
      privacy: {
        enabled: true,
        clippingNorm: 1,
        noiseMultiplier: 0.8,
        delta: 1e-5,
      },
      secureAggregation: {
        enabled: true,
        maskScale: 1,
      },
      experimentName: "Demo · Privacy-preserving federation",
    },
  },
];

export function getDemoScenario(id: DemoScenarioId): DemoScenario {
  const scenario = DEMO_SCENARIOS.find((candidate) => candidate.id === id);

  if (!scenario) {
    throw new Error(`Unknown PrivateMesh demo scenario: ${id}`);
  }

  return scenario;
}

export async function runDemoScenario(
  api: PrivateMeshClient,
  id: DemoScenarioId,
) {
  const scenario = getDemoScenario(id);

  if (scenario.kind === "comparison") {
    const { runAttackDefenseComparison } = await import("./attackDefenseComparison");

    return {
      scenario,
      result: await runAttackDefenseComparison(api, scenario.options),
    };
  }

  const { runMultiClientSimulation } = await import("./multiClientSimulation");

  return {
    scenario,
    result: await runMultiClientSimulation(api, scenario.options),
  };
}
