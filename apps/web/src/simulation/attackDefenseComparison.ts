import type { PrivateMeshClient } from "../api/privateMeshClient";
import type { InstitutionProfileName } from "../ml/types";

import type {
  SimulationAggregationStrategy,
  SimulationAttackConfig,
  SimulationRoundSummary,
} from "./multiClientSimulation";

import { runMultiClientSimulation } from "./multiClientSimulation";

export const COMPARISON_STRATEGIES: readonly SimulationAggregationStrategy[] = [
  "fedavg",
  "coordinate_median",
  "trimmed_mean",
];

export interface AttackDefenseComparisonOptions {
  rounds?: number;
  datasetSize?: number;
  localEpochs?: number;
  learningRate?: number;
  attack?: SimulationAttackConfig;
  institutions?: readonly InstitutionProfileName[];
  experimentNamePrefix?: string;
}

export interface ParameterDivergence {
  l2Distance: number;
  meanAbsoluteDelta: number;
  maxAbsoluteDelta: number;
}

export interface StrategyComparisonResult {
  strategy: SimulationAggregationStrategy;
  cleanExperimentId: string;
  attackedExperimentId: string;
  cleanFinalRound: SimulationRoundSummary;
  attackedFinalRound: SimulationRoundSummary;
  parameterDivergence: ParameterDivergence;
  driftReductionVsFedAvgPercent: number | null;
}

export interface AttackDefenseComparisonResult {
  attack: SimulationAttackConfig;
  strategies: StrategyComparisonResult[];
}

function finalRound(rounds: SimulationRoundSummary[]): SimulationRoundSummary {
  const result = rounds[rounds.length - 1];

  if (!result) {
    throw new Error("A comparison simulation produced no completed rounds.");
  }

  return result;
}

export function calculateParameterDivergence(
  clean: Pick<SimulationRoundSummary, "weights" | "bias">,
  attacked: Pick<SimulationRoundSummary, "weights" | "bias">,
): ParameterDivergence {
  if (clean.weights.length !== attacked.weights.length) {
    throw new Error("Compared global models must have matching dimensions.");
  }

  const deltas = clean.weights.map(
    (weight, index) => attacked.weights[index] - weight,
  );

  deltas.push(attacked.bias - clean.bias);

  const absoluteDeltas = deltas.map(Math.abs);

  const squaredTotal = deltas.reduce((sum, delta) => sum + delta * delta, 0);

  return {
    l2Distance: Math.sqrt(squaredTotal),

    meanAbsoluteDelta:
      absoluteDeltas.reduce((sum, delta) => sum + delta, 0) /
      absoluteDeltas.length,

    maxAbsoluteDelta: Math.max(...absoluteDeltas),
  };
}

export async function runAttackDefenseComparison(
  api: PrivateMeshClient,
  options: AttackDefenseComparisonOptions = {},
): Promise<AttackDefenseComparisonResult> {
  const attack = options.attack ?? {
    institution: "nova",
    attack: {
      type: "scale",
      factor: 20,
    },
  };

  const prefix = options.experimentNamePrefix ?? "Attack-defense comparison";

  const results: StrategyComparisonResult[] = [];

  for (const strategy of COMPARISON_STRATEGIES) {
    const commonOptions = {
      rounds: options.rounds ?? 2,
      datasetSize: options.datasetSize ?? 64,
      localEpochs: options.localEpochs ?? 1,
      learningRate: options.learningRate ?? 0.01,
      aggregationStrategy: strategy,
      institutions: options.institutions,
    };

    const clean = await runMultiClientSimulation(api, {
      ...commonOptions,
      experimentName: `${prefix} ${strategy} clean`,
    });

    const attacked = await runMultiClientSimulation(api, {
      ...commonOptions,
      experimentName: `${prefix} ${strategy} attacked`,
      attack,
    });

    const cleanFinalRound = finalRound(clean.rounds);

    const attackedFinalRound = finalRound(attacked.rounds);

    results.push({
      strategy,

      cleanExperimentId: clean.experiment.id,

      attackedExperimentId: attacked.experiment.id,

      cleanFinalRound,

      attackedFinalRound,

      parameterDivergence: calculateParameterDivergence(
        cleanFinalRound,
        attackedFinalRound,
      ),

      driftReductionVsFedAvgPercent: null,
    });
  }

  const fedAvg = results.find(({ strategy }) => strategy === "fedavg");

  if (!fedAvg) {
    throw new Error("FedAvg comparison baseline is missing.");
  }

  const fedAvgDrift = fedAvg.parameterDivergence.l2Distance;

  return {
    attack,

    strategies: results.map((result) => ({
      ...result,

      driftReductionVsFedAvgPercent:
        result.strategy === "fedavg"
          ? 0
          : fedAvgDrift === 0
            ? null
            : (1 - result.parameterDivergence.l2Distance / fedAvgDrift) * 100,
    })),
  };
}
