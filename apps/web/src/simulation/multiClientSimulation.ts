import type {
  ModelPoisoningAttack,
  ParticipantRole,
} from "../attacks/modelPoisoning";

import type {
  AggregatedModel,
  Experiment,
  PrivateMeshClient,
} from "../api/privateMeshClient";

import { PrivateMeshClient as DefaultPrivateMeshClient } from "../api/privateMeshClient";

import { enrollBrowserParticipant } from "../federation/browserFederation";

import { generateFraudDataset } from "../ml/fraudDataset";

import type { InstitutionProfileName } from "../ml/types";

export interface SimulationBankSpec {
  institution: InstitutionProfileName;
  clientKey: string;
  displayName: string;
  organization: string;
  seed: number;
}

export const SIMULATION_BANKS: readonly SimulationBankSpec[] = [
  {
    institution: "northstar",
    clientKey: "northstar-browser",
    displayName: "Northstar Browser",
    organization: "Northstar Bank",
    seed: 6101,
  },
  {
    institution: "atlas",
    clientKey: "atlas-browser",
    displayName: "Atlas Browser",
    organization: "Atlas Bank",
    seed: 6102,
  },
  {
    institution: "meridian",
    clientKey: "meridian-browser",
    displayName: "Meridian Browser",
    organization: "Meridian Bank",
    seed: 6103,
  },
  {
    institution: "nova",
    clientKey: "nova-browser",
    displayName: "Nova Browser",
    organization: "Nova Bank",
    seed: 6104,
  },
];

export type SimulationAggregationStrategy =
  "fedavg" | "coordinate_median" | "trimmed_mean";

export interface SimulationAttackConfig {
  institution: InstitutionProfileName;
  attack: ModelPoisoningAttack;
}

export interface MultiClientSimulationOptions {
  rounds?: number;
  datasetSize?: number;
  localEpochs?: number;
  learningRate?: number;
  experimentName?: string;
  aggregationStrategy?: SimulationAggregationStrategy;
  institutions?: readonly InstitutionProfileName[];
  attack?: SimulationAttackConfig;
}

export interface SimulationClientSummary {
  clientId: string;
  institution: InstitutionProfileName;
  organization: string;
  datasetSize: number;
  fraudRate: number;
  role: ParticipantRole;
  attackType: ModelPoisoningAttack["type"] | null;
}

export interface SimulationRoundSummary {
  roundId: string;
  roundNumber: number;
  aggregationStrategy: SimulationAggregationStrategy;
  participantCount: number;
  contributorCount: number;
  totalSampleCount: number;
  weights: number[];
  bias: number;
  weightedTrainingLoss: number | null;
  weightedTrainingAccuracy: number | null;
}

export interface MultiClientSimulationResult {
  experiment: Experiment;
  clients: SimulationClientSummary[];
  rounds: SimulationRoundSummary[];
}

function requireInteger(
  value: number,
  name: string,
  minimum: number,
  maximum: number,
): void {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(
      `${name} must be an integer between ` + `${minimum} and ${maximum}.`,
    );
  }
}

function resolveSimulationBanks(
  institutions: readonly InstitutionProfileName[] | undefined,
): readonly SimulationBankSpec[] {
  if (institutions === undefined) {
    return SIMULATION_BANKS;
  }

  const uniqueInstitutions = new Set(institutions);

  if (uniqueInstitutions.size !== institutions.length) {
    throw new Error("Simulation institutions must be unique.");
  }

  if (
    institutions.length < 2 ||
    institutions.length > SIMULATION_BANKS.length
  ) {
    throw new Error(
      `Simulation requires between 2 and ${SIMULATION_BANKS.length} institutions.`,
    );
  }

  return institutions.map((institution) => {
    const bank = SIMULATION_BANKS.find(
      (candidate) => candidate.institution === institution,
    );

    if (!bank) {
      throw new Error(`Unknown simulation institution: ${institution}.`);
    }

    return bank;
  });
}

function summarizeAggregate(
  aggregate: AggregatedModel,
  participantCount: number,
  aggregationStrategy: SimulationAggregationStrategy,
): SimulationRoundSummary {
  if (aggregate.strategy !== aggregationStrategy) {
    throw new Error(
      `Expected ${aggregationStrategy} aggregation but received ${aggregate.strategy}.`,
    );
  }

  return {
    roundId: aggregate.round_id,
    roundNumber: aggregate.round_number,
    aggregationStrategy,
    participantCount,
    contributorCount: aggregate.contributor_count,
    totalSampleCount: aggregate.total_sample_count,
    weights: [...aggregate.weights],
    bias: aggregate.bias,
    weightedTrainingLoss: aggregate.weighted_training_loss,
    weightedTrainingAccuracy: aggregate.weighted_training_accuracy,
  };
}

export async function runMultiClientSimulation(
  api: PrivateMeshClient = new DefaultPrivateMeshClient(),
  options: MultiClientSimulationOptions = {},
): Promise<MultiClientSimulationResult> {
  const rounds = options.rounds ?? 3;
  const datasetSize = options.datasetSize ?? 256;
  const localEpochs = options.localEpochs ?? 1;
  const learningRate = options.learningRate ?? 0.01;
  const aggregationStrategy = options.aggregationStrategy ?? "fedavg";
  const attackConfig = options.attack;

  const selectedBanks = resolveSimulationBanks(options.institutions);

  requireInteger(rounds, "rounds", 1, 1000);

  requireInteger(datasetSize, "datasetSize", 1, 100_000_000);

  requireInteger(localEpochs, "localEpochs", 1, 100);

  if (!Number.isFinite(learningRate) || learningRate <= 0 || learningRate > 1) {
    throw new Error("learningRate must be greater than 0 " + "and at most 1.");
  }

  if (
    attackConfig &&
    !selectedBanks.some(
      ({ institution }) => institution === attackConfig.institution,
    )
  ) {
    throw new Error(
      "Attack institution is not part of the selected simulation.",
    );
  }

  const createdExperiment = await api.createExperiment({
    name: options.experimentName ?? "Four-bank fraud federation",
    description: "Multi-client browser federation simulation",
    rounds,
    minimum_clients: selectedBanks.length,
    local_epochs: localEpochs,
    learning_rate: learningRate,
    aggregation_strategy: aggregationStrategy,
    model_type: "logistic_regression",
    dataset_type: "synthetic_fraud",
  });

  await api.startExperiment(createdExperiment.id);

  const enrollments = [];

  for (const bank of selectedBanks) {
    const dataset = generateFraudDataset({
      institution: bank.institution,
      size: datasetSize,
      seed: bank.seed,
    });

    const enrollment = await enrollBrowserParticipant(
      api,
      createdExperiment.id,
      dataset,
      {
        clientKey: bank.clientKey,
        displayName: bank.displayName,
        organization: bank.organization,
      },
    );

    enrollments.push({
      bank,
      dataset,
      enrollment,
    });
  }

  const readiness = await api.getReadiness(createdExperiment.id);

  if (
    !readiness.minimum_reached ||
    readiness.ready_clients < selectedBanks.length
  ) {
    throw new Error(
      "All simulation clients must be ready " + "before training begins.",
    );
  }

  const roundSummaries: SimulationRoundSummary[] = [];

  for (let roundIndex = 0; roundIndex < rounds; roundIndex += 1) {
    const trainingRound = await api.startRound(createdExperiment.id);

    const selected = enrollments.filter(({ enrollment }) =>
      trainingRound.participant_client_ids.includes(enrollment.client.id),
    );

    if (selected.length !== trainingRound.expected_updates) {
      throw new Error(
        "Simulation could not resolve every " + "selected round participant.",
      );
    }

    for (const { bank, enrollment } of selected) {
      if (attackConfig?.institution === bank.institution) {
        await enrollment.participant.executeRound(trainingRound, {
          shuffle: false,
          attackProfile: {
            role: "malicious",
            attack: attackConfig.attack,
          },
        });

        continue;
      }

      await enrollment.participant.executeRound(trainingRound, {
        shuffle: false,
      });
    }

    const aggregate = await api.aggregateRound(
      createdExperiment.id,
      trainingRound.id,
    );

    roundSummaries.push(
      summarizeAggregate(aggregate, selected.length, aggregationStrategy),
    );
  }

  const experiment = await api.getExperiment(createdExperiment.id);

  return {
    experiment,

    clients: enrollments.map(({ bank, dataset, enrollment }) => ({
      clientId: enrollment.client.id,
      institution: bank.institution,
      organization: bank.organization,
      datasetSize: dataset.transactions.length,
      fraudRate: dataset.fraudRate,
      role:
        attackConfig?.institution === bank.institution ? "malicious" : "honest",
      attackType:
        attackConfig?.institution === bank.institution
          ? attackConfig.attack.type
          : null,
    })),

    rounds: roundSummaries,
  };
}
