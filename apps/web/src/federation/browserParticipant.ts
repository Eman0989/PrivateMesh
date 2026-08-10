import type {
  AggregatedModel,
  Experiment,
  FederatedClient,
  PrivateMeshClient,
  TrainingRound,
  UpdateSubmissionResult,
} from "../api/privateMeshClient";

import type { ParticipantAttackProfile } from "../attacks/modelPoisoning";

import { applyParticipantAttack } from "../attacks/modelPoisoning";

import {
  trainFederatedRound,
  type GlobalModelSnapshot,
} from "../ml/federatedRound";

import type { FraudDataset } from "../ml/types";

import {
  privatizeFederatedUpdate,
  type DifferentialPrivacyConfig,
  type PrivacyDiagnostics,
} from "../privacy/differentialPrivacy";

import {
  applyFedAvgWeightedMask,
  type WeightedModelMask,
} from "../secureAggregation/pairwiseMasking";

export interface ExecuteRoundResult {
  round: TrainingRound;
  previousGlobalModel: GlobalModelSnapshot | null;
  privacyDiagnostics: PrivacyDiagnostics | null;
  submission: UpdateSubmissionResult;
}

export class BrowserFederationParticipant {
  readonly api: PrivateMeshClient;
  readonly experimentId: string;
  readonly client: FederatedClient;
  readonly dataset: FraudDataset;

  constructor(
    api: PrivateMeshClient,
    experimentId: string,
    client: FederatedClient,
    dataset: FraudDataset,
  ) {
    this.api = api;
    this.experimentId = experimentId;
    this.client = client;
    this.dataset = dataset;

    if (client.experiment_id !== experimentId) {
      throw new Error(
        "Federated client does not belong to the supplied experiment.",
      );
    }

    if (client.dataset_size !== dataset.transactions.length) {
      throw new Error(
        "Registered client dataset size does not match the local dataset.",
      );
    }

    if (client.feature_count !== dataset.featureCount) {
      throw new Error(
        "Registered client feature count does not match the local dataset.",
      );
    }
  }

  private async getPreviousGlobalModel(
    round: TrainingRound,
  ): Promise<AggregatedModel | null> {
    if (round.round_number === 1) {
      return null;
    }

    const rounds = await this.api.listRounds(this.experimentId);

    const previousRound = rounds.find(
      (candidate) => candidate.round_number === round.round_number - 1,
    );

    if (!previousRound) {
      throw new Error(
        `Previous round ${round.round_number - 1} was not found.`,
      );
    }

    if (previousRound.status !== "completed") {
      throw new Error(
        `Previous round ${previousRound.round_number} is not completed.`,
      );
    }

    return this.api.getAggregate(this.experimentId, previousRound.id);
  }

  private validateRound(round: TrainingRound): void {
    if (round.experiment_id !== this.experimentId) {
      throw new Error("Training round does not belong to this experiment.");
    }

    if (round.status !== "collecting_updates") {
      throw new Error(`Round ${round.round_number} is not accepting updates.`);
    }

    if (!round.participant_client_ids.includes(this.client.id)) {
      throw new Error("This browser client is not a participant in the round.");
    }

    if (round.model_dimension !== this.dataset.featureCount) {
      throw new Error(
        "Round model dimension does not match the local dataset.",
      );
    }
  }

  async executeRound(
    round: TrainingRound,
    options: {
      shuffle?: boolean;
      attackProfile?: ParticipantAttackProfile;
      privacy?: DifferentialPrivacyConfig;
      secureAggregationMask?: WeightedModelMask;
    } = {},
  ): Promise<ExecuteRoundResult> {
    this.validateRound(round);

    const experiment: Experiment = await this.api.getExperiment(
      this.experimentId,
    );

    const previousGlobalModel = await this.getPreviousGlobalModel(round);

    const payload = await trainFederatedRound(
      this.dataset,
      previousGlobalModel,
      {
        epochs: experiment.local_epochs,
        learningRate: experiment.learning_rate,
        batchSize: 32,
        shuffle: options.shuffle ?? true,
      },
    );

    const privacyResult = options.privacy
      ? privatizeFederatedUpdate(payload, options.privacy, previousGlobalModel)
      : null;

    const submittedPayload = applyParticipantAttack(
      privacyResult?.update ?? payload,
      options.attackProfile ?? {
        role: "honest",
      },
    );

    const federationPayload = options.secureAggregationMask
      ? applyFedAvgWeightedMask(submittedPayload, options.secureAggregationMask)
      : submittedPayload;

    const submission = await this.api.submitUpdate(
      this.experimentId,
      round.id,
      this.client.id,
      federationPayload,
    );

    return {
      round,
      previousGlobalModel,
      privacyDiagnostics: privacyResult?.diagnostics ?? null,
      submission,
    };
  }
}
