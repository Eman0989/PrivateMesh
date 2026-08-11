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

import type { DifferentialPrivacyConfig } from "../privacy/differentialPrivacy";

import { createPairwiseWeightedMasks } from "../secureAggregation/pairwiseMasking";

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

export interface SimulationSecureAggregationConfig {
  enabled: boolean;
  maskScale?: number;
}

export type FederationProgressEvent =
  | {
      type: "experiment_created";
      experimentId: string;
      totalRounds: number;
      institutions: InstitutionProfileName[];
      aggregationStrategy: SimulationAggregationStrategy;
    }
  | {
      type: "client_ready";
      experimentId: string;
      clientId: string;
      institution: InstitutionProfileName;
    }
  | {
      type: "round_started";
      experimentId: string;
      roundId: string;
      roundNumber: number;
      totalRounds: number;
      institutions: InstitutionProfileName[];
    }
  | {
      type: "client_training";
      experimentId: string;
      roundId: string;
      roundNumber: number;
      clientId: string;
      institution: InstitutionProfileName;
      role: ParticipantRole;
    }
  | {
      type: "client_attacked";
      experimentId: string;
      roundId: string;
      roundNumber: number;
      clientId: string;
      institution: InstitutionProfileName;
      attackType: ModelPoisoningAttack["type"];
    }
  | {
      type: "client_submitted";
      experimentId: string;
      roundId: string;
      roundNumber: number;
      clientId: string;
      institution: InstitutionProfileName;
      role: ParticipantRole;
    }
  | {
      type: "aggregation_started";
      experimentId: string;
      roundId: string;
      roundNumber: number;
      aggregationStrategy: SimulationAggregationStrategy;
    }
  | {
      type: "round_completed";
      experimentId: string;
      roundId: string;
      roundNumber: number;
      aggregationStrategy: SimulationAggregationStrategy;
      weightedTrainingLoss: number | null;
      weightedTrainingAccuracy: number | null;
    }
  | {
      type: "experiment_completed";
      experimentId: string;
      totalRounds: number;
    };

export type FederationProgressListener = (
  event: FederationProgressEvent,
) => void | Promise<void>;

export interface MultiClientSimulationOptions {
  rounds?: number;
  datasetSize?: number;
  localEpochs?: number;
  learningRate?: number;
  experimentName?: string;
  aggregationStrategy?: SimulationAggregationStrategy;
  institutions?: readonly InstitutionProfileName[];
  attack?: SimulationAttackConfig;
  privacy?: DifferentialPrivacyConfig;
  secureAggregation?: SimulationSecureAggregationConfig;
  onProgress?: FederationProgressListener;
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

async function emitProgress(
  listener: FederationProgressListener | undefined,
  event: FederationProgressEvent,
): Promise<void> {
  if (listener) {
    await listener(event);
  }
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
  const secureAggregationConfig = options.secureAggregation;
  const onProgress = options.onProgress;

  const selectedBanks = resolveSimulationBanks(options.institutions);

  requireInteger(rounds, "rounds", 1, 1000);

  requireInteger(datasetSize, "datasetSize", 1, 100_000_000);

  requireInteger(localEpochs, "localEpochs", 1, 100);

  if (!Number.isFinite(learningRate) || learningRate <= 0 || learningRate > 1) {
    throw new Error("learningRate must be greater than 0 " + "and at most 1.");
  }

  if (secureAggregationConfig?.enabled) {
    if (aggregationStrategy !== "fedavg") {
      throw new Error(
        "Secure aggregation is currently supported only with FedAvg.",
      );
    }

    const maskScale = secureAggregationConfig.maskScale ?? 1;

    if (!Number.isFinite(maskScale) || maskScale <= 0) {
      throw new Error("Secure aggregation maskScale must be greater than 0.");
    }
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
    ...(options.privacy
      ? {
          differential_privacy_enabled: options.privacy.enabled,
          clipping_norm: options.privacy.clippingNorm,
          noise_multiplier: options.privacy.noiseMultiplier,
          delta: options.privacy.delta,
        }
      : {}),
    ...(options.secureAggregation
      ? {
          secure_aggregation_enabled: options.secureAggregation.enabled,
          secure_aggregation_mask_scale:
            options.secureAggregation.maskScale ?? 1,
        }
      : {}),
  });

  try {
    await emitProgress(onProgress, {
    type: "experiment_created",
    experimentId: createdExperiment.id,
    totalRounds: rounds,
    institutions: selectedBanks.map(({ institution }) => institution),
    aggregationStrategy,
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

    await emitProgress(onProgress, {
      type: "client_ready",
      experimentId: createdExperiment.id,
      clientId: enrollment.client.id,
      institution: bank.institution,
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

    await emitProgress(onProgress, {
      type: "round_started",
      experimentId: createdExperiment.id,
      roundId: trainingRound.id,
      roundNumber: trainingRound.round_number,
      totalRounds: rounds,
      institutions: selected.map(({ bank }) => bank.institution),
    });

    if (selected.length !== trainingRound.expected_updates) {
      throw new Error(
        "Simulation could not resolve every " + "selected round participant.",
      );
    }

    const secureAggregationMasks = secureAggregationConfig?.enabled
      ? createPairwiseWeightedMasks(
          selected.map(({ enrollment }) => enrollment.client.id),
          trainingRound.model_dimension,
          secureAggregationConfig.maskScale ?? 1,
        )
      : null;

    for (const { bank, enrollment } of selected) {
      const malicious = attackConfig?.institution === bank.institution;

      const role: ParticipantRole = malicious ? "malicious" : "honest";

      const secureAggregationMask = secureAggregationMasks?.get(
        enrollment.client.id,
      );

      if (secureAggregationMasks && !secureAggregationMask) {
        throw new Error(
          `Secure aggregation mask was not found for client ${enrollment.client.id}.`,
        );
      }

      await emitProgress(onProgress, {
        type: "client_training",
        experimentId: createdExperiment.id,
        roundId: trainingRound.id,
        roundNumber: trainingRound.round_number,
        clientId: enrollment.client.id,
        institution: bank.institution,
        role,
      });

      if (malicious && attackConfig) {
        await enrollment.participant.executeRound(trainingRound, {
          shuffle: false,
          privacy: options.privacy,
          ...(secureAggregationMask ? { secureAggregationMask } : {}),
          attackProfile: {
            role: "malicious",
            attack: attackConfig.attack,
          },
        });

        await emitProgress(onProgress, {
          type: "client_attacked",
          experimentId: createdExperiment.id,
          roundId: trainingRound.id,
          roundNumber: trainingRound.round_number,
          clientId: enrollment.client.id,
          institution: bank.institution,
          attackType: attackConfig.attack.type,
        });
      } else {
        await enrollment.participant.executeRound(trainingRound, {
          shuffle: false,
          privacy: options.privacy,
          ...(secureAggregationMask ? { secureAggregationMask } : {}),
        });
      }

      await emitProgress(onProgress, {
        type: "client_submitted",
        experimentId: createdExperiment.id,
        roundId: trainingRound.id,
        roundNumber: trainingRound.round_number,
        clientId: enrollment.client.id,
        institution: bank.institution,
        role,
      });
    }

    await emitProgress(onProgress, {
      type: "aggregation_started",
      experimentId: createdExperiment.id,
      roundId: trainingRound.id,
      roundNumber: trainingRound.round_number,
      aggregationStrategy,
    });

    const aggregate = await api.aggregateRound(
      createdExperiment.id,
      trainingRound.id,
    );

    const roundSummary = summarizeAggregate(
      aggregate,
      selected.length,
      aggregationStrategy,
    );

    roundSummaries.push(roundSummary);

    await emitProgress(onProgress, {
      type: "round_completed",
      experimentId: createdExperiment.id,
      roundId: trainingRound.id,
      roundNumber: trainingRound.round_number,
      aggregationStrategy,
      weightedTrainingLoss: roundSummary.weightedTrainingLoss,
      weightedTrainingAccuracy: roundSummary.weightedTrainingAccuracy,
    });
  }

  const experiment = await api.getExperiment(createdExperiment.id);

  await emitProgress(onProgress, {
    type: "experiment_completed",
    experimentId: createdExperiment.id,
    totalRounds: rounds,
  });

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
  } catch (error) {
    try {
      await api.failExperiment(
        createdExperiment.id,
      );
    } catch {
      /*
       * Recovery must never replace the original
       * federation failure presented to the caller.
       */
    }

    throw error;
  }
}
