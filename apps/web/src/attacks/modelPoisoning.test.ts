import { describe, expect, it } from "vitest";

import type { FederatedUpdatePayload } from "../ml/federationUpdate";

import { applyModelPoisoning, applyParticipantAttack } from "./modelPoisoning";

function makeUpdate(): FederatedUpdatePayload {
  return {
    sample_count: 128,
    weights: [0.1, -0.2, 0.3],
    bias: 0.05,
    training_loss: 0.4,
    training_accuracy: 0.82,
  };
}

describe("model poisoning attacks", () => {
  it("leaves an honest participant update unchanged", () => {
    const update = makeUpdate();

    const result = applyParticipantAttack(update, {
      role: "honest",
    });

    expect(result).toEqual(update);

    expect(result).not.toBe(update);

    expect(result.weights).not.toBe(update.weights);
  });

  it("flips model parameters for a sign-flip attacker", () => {
    const update = makeUpdate();

    const result = applyModelPoisoning(update, {
      type: "sign_flip",
    });

    expect(result.weights).toEqual([-0.1, 0.2, -0.3]);

    expect(result.bias).toBe(-0.05);

    expect(result.sample_count).toBe(128);

    expect(result.training_loss).toBe(0.4);

    expect(result.training_accuracy).toBe(0.82);
  });

  it("amplifies model parameters for a scale attacker", () => {
    const update = makeUpdate();

    const result = applyModelPoisoning(update, {
      type: "scale",
      factor: 20,
    });

    expect(result.weights).toEqual([2, -4, 6]);

    expect(result.bias).toBe(1);

    expect(result.sample_count).toBe(update.sample_count);
  });

  it("does not mutate the trained update", () => {
    const update = makeUpdate();

    const originalWeights = [...update.weights];

    applyModelPoisoning(update, {
      type: "scale",
      factor: 20,
    });

    expect(update.weights).toEqual(originalWeights);

    expect(update.bias).toBe(0.05);
  });

  it("rejects an invalid scale factor", () => {
    const update = makeUpdate();

    expect(() =>
      applyModelPoisoning(update, {
        type: "scale",
        factor: 1,
      }),
    ).toThrow("greater than 1");
  });
});
