import type { FederatedUpdatePayload } from "../ml/federationUpdate";

export type ParticipantRole = "honest" | "malicious";

export type ModelPoisoningAttack =
  | {
      type: "sign_flip";
    }
  | {
      type: "scale";
      factor: number;
    };

export type ParticipantAttackProfile =
  | {
      role: "honest";
    }
  | {
      role: "malicious";
      attack: ModelPoisoningAttack;
    };

function cloneUpdate(update: FederatedUpdatePayload): FederatedUpdatePayload {
  return {
    ...update,
    weights: [...update.weights],
  };
}

function assertFiniteParameters(weights: number[], bias: number): void {
  if (!weights.every(Number.isFinite) || !Number.isFinite(bias)) {
    throw new Error("Poisoned model parameters must remain finite.");
  }
}

export function applyModelPoisoning(
  update: FederatedUpdatePayload,
  attack: ModelPoisoningAttack,
): FederatedUpdatePayload {
  let weights: number[];
  let bias: number;

  if (attack.type === "sign_flip") {
    weights = update.weights.map((weight) => -weight);

    bias = -update.bias;
  } else {
    if (!Number.isFinite(attack.factor) || attack.factor <= 1) {
      throw new Error(
        "Scale attack factor must be a finite number greater than 1.",
      );
    }

    weights = update.weights.map((weight) => weight * attack.factor);

    bias = update.bias * attack.factor;
  }

  assertFiniteParameters(weights, bias);

  return {
    ...update,
    weights,
    bias,
  };
}

export function applyParticipantAttack(
  update: FederatedUpdatePayload,
  profile: ParticipantAttackProfile,
): FederatedUpdatePayload {
  if (profile.role === "honest") {
    return cloneUpdate(update);
  }

  return applyModelPoisoning(update, profile.attack);
}
