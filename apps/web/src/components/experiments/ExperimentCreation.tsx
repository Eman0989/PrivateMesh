import { type FormEvent, useMemo, useState } from "react";

import type { InstitutionProfileName } from "../../ml/types";

import { estimateSingleReleaseEpsilon } from "../../privacy/differentialPrivacy";

import {
  SIMULATION_BANKS,
  type MultiClientSimulationOptions,
  type SimulationAggregationStrategy,
} from "../../simulation/multiClientSimulation";

import "./ExperimentCreation.css";

type AttackType = "none" | "scale" | "sign_flip";

interface ExperimentCreationProps {
  onBack: () => void;
  onLaunch: (options: MultiClientSimulationOptions) => void;
}

const aggregationOptions: Array<{
  value: SimulationAggregationStrategy;
  name: string;
  description: string;
}> = [
  {
    value: "fedavg",
    name: "FedAvg",
    description:
      "Sample-weighted average. Fast, standard, but vulnerable to poisoned updates.",
  },
  {
    value: "coordinate_median",
    name: "Coordinate Median",
    description:
      "Uses the median parameter value across clients to suppress extreme outliers.",
  },
  {
    value: "trimmed_mean",
    name: "Trimmed Mean",
    description:
      "Removes extreme client values before calculating the aggregate.",
  },
];

function ShieldMark() {
  return (
    <div className="shield-mark" aria-hidden="true">
      <div className="shield-core" />
    </div>
  );
}

function ExperimentCreation({ onBack, onLaunch }: ExperimentCreationProps) {
  const [name, setName] = useState("Four-bank fraud federation");

  const [selectedInstitutions, setSelectedInstitutions] = useState<
    InstitutionProfileName[]
  >(SIMULATION_BANKS.map(({ institution }) => institution));

  const [rounds, setRounds] = useState(10);

  const [datasetSize, setDatasetSize] = useState(256);

  const [localEpochs, setLocalEpochs] = useState(2);

  const [learningRate, setLearningRate] = useState(0.05);

  const [aggregationStrategy, setAggregationStrategy] =
    useState<SimulationAggregationStrategy>("coordinate_median");

  const [attackType, setAttackType] = useState<AttackType>("scale");

  const [attacker, setAttacker] = useState<InstitutionProfileName>("nova");

  const [scaleFactor, setScaleFactor] = useState(20);

  const [privacyEnabled, setPrivacyEnabled] = useState(false);

  const [clippingNorm, setClippingNorm] = useState(1);

  const [noiseMultiplier, setNoiseMultiplier] = useState(0.8);

  const [privacyDelta, setPrivacyDelta] = useState(1e-5);

  const [secureAggregationEnabled, setSecureAggregationEnabled] =
    useState(false);

  const [secureAggregationMaskScale, setSecureAggregationMaskScale] =
    useState(1);

  const selectedSet = useMemo(
    () => new Set(selectedInstitutions),
    [selectedInstitutions],
  );

  const selectedBanks = useMemo(
    () =>
      SIMULATION_BANKS.filter(({ institution }) =>
        selectedSet.has(institution),
      ),
    [selectedSet],
  );

  const totalLocalRecords = selectedInstitutions.length * datasetSize;

  const attackEnabled = attackType !== "none";

  const privacySettingsValid =
    Number.isFinite(clippingNorm) &&
    clippingNorm > 0 &&
    Number.isFinite(noiseMultiplier) &&
    noiseMultiplier >= 0 &&
    Number.isFinite(privacyDelta) &&
    privacyDelta > 0 &&
    privacyDelta < 1;

  const privacyEpsilon =
    privacyEnabled && privacySettingsValid
      ? estimateSingleReleaseEpsilon({
          enabled: true,
          clippingNorm,
          noiseMultiplier,
          delta: privacyDelta,
        })
      : null;

  const secureAggregationSettingsValid =
    Number.isFinite(secureAggregationMaskScale) &&
    secureAggregationMaskScale > 0;

  const launchDisabled =
    selectedInstitutions.length < 2 ||
    name.trim().length < 3 ||
    rounds < 1 ||
    localEpochs < 1 ||
    learningRate <= 0 ||
    learningRate > 1 ||
    (privacyEnabled && !privacySettingsValid) ||
    (secureAggregationEnabled &&
      (aggregationStrategy !== "fedavg" ||
        !secureAggregationSettingsValid)) ||
    (attackType === "scale" && scaleFactor <= 1);

  function selectAggregationStrategy(
    strategy: SimulationAggregationStrategy,
  ) {
    setAggregationStrategy(strategy);

    if (strategy !== "fedavg") {
      setSecureAggregationEnabled(false);
    }
  }

  function toggleInstitution(institution: InstitutionProfileName) {
    setSelectedInstitutions((current) => {
      const isSelected = current.includes(institution);

      if (isSelected) {
        if (current.length <= 2) {
          return current;
        }

        const next = current.filter((item) => item !== institution);

        if (attacker === institution) {
          setAttacker(next[0]);
        }

        return next;
      }

      return [...current, institution];
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (launchDisabled) {
      return;
    }

    onLaunch({
      experimentName: name.trim(),
      institutions: selectedInstitutions,
      rounds,
      datasetSize,
      localEpochs,
      learningRate,
      aggregationStrategy,
      privacy: privacyEnabled
        ? {
            enabled: true,
            clippingNorm,
            noiseMultiplier,
            delta: privacyDelta,
          }
        : undefined,
      secureAggregation: secureAggregationEnabled
        ? {
            enabled: true,
            maskScale: secureAggregationMaskScale,
          }
        : undefined,
      attack:
        attackType === "none"
          ? undefined
          : {
              institution: attacker,
              attack:
                attackType === "scale"
                  ? {
                      type: "scale",
                      factor: scaleFactor,
                    }
                  : {
                      type: "sign_flip",
                    },
            },
    });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <ShieldMark />

          <div>
            <strong>PrivateMesh</strong>

            <span>Security Lab</span>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary navigation">
          <button className="nav-item" type="button" onClick={onBack}>
            <span className="nav-glyph">01</span>
            Overview
          </button>

          <button className="nav-item nav-active" type="button">
            <span className="nav-glyph">02</span>
            Experiments
          </button>

          <button className="nav-item" type="button" disabled>
            <span className="nav-glyph">03</span>
            Participants
          </button>

          <button className="nav-item" type="button" disabled>
            <span className="nav-glyph">04</span>
            Defenses
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="privacy-card">
            <div className="privacy-icon">✓</div>

            <div>
              <strong>Local data protected</strong>

              <span>Raw transactions never leave the browser.</span>
            </div>
          </div>

          <div className="version">
            PrivateMesh
            <span>v0.1.0</span>
          </div>
        </div>
      </aside>

      <main className="dashboard experiment-dashboard">
        <header className="topbar experiment-topbar">
          <div>
            <span className="eyebrow">FEDERATION CONTROL</span>

            <h1>New experiment</h1>
          </div>

          <button
            className="experiment-back-button"
            type="button"
            onClick={onBack}
          >
            ← Overview
          </button>
        </header>

        <section className="experiment-intro">
          <div>
            <span className="experiment-intro-kicker">EXPERIMENT BUILDER</span>

            <h2>Configure the federation before it goes live.</h2>

            <p>
              Choose which institutions participate, define the training
              strategy and inject an adversarial client if you want to test the
              federation under attack.
            </p>
          </div>

          <div className="experiment-intro-status">
            <span>CONFIGURATION</span>

            <strong>DRAFT</strong>
          </div>
        </section>

        <form onSubmit={handleSubmit} className="experiment-form">
          <div className="experiment-layout">
            <div className="experiment-sections">
              <section className="experiment-panel">
                <div className="experiment-panel-heading">
                  <div>
                    <span>01 / FEDERATION</span>

                    <h3>Participants</h3>
                  </div>

                  <strong className="experiment-count">
                    {selectedInstitutions.length}
                    /4 selected
                  </strong>
                </div>

                <p className="experiment-panel-description">
                  Every selected bank keeps its synthetic transaction dataset
                  locally and submits only trained model parameters.
                </p>

                <div className="experiment-bank-grid">
                  {SIMULATION_BANKS.map((bank) => {
                    const selected = selectedSet.has(bank.institution);

                    const isAttacker =
                      attackEnabled && attacker === bank.institution;

                    return (
                      <button
                        key={bank.institution}
                        type="button"
                        className={[
                          "experiment-bank-card",

                          selected ? "experiment-bank-selected" : "",

                          isAttacker ? "experiment-bank-attacker" : "",
                        ].join(" ")}
                        onClick={() => toggleInstitution(bank.institution)}
                      >
                        <div className="experiment-bank-top">
                          <span className="experiment-bank-avatar">
                            {bank.organization.charAt(0)}
                          </span>

                          <span className="experiment-bank-check">
                            {selected ? "✓" : "○"}
                          </span>
                        </div>

                        <strong>{bank.organization}</strong>

                        <small>Browser participant</small>

                        {isAttacker && (
                          <span className="experiment-bank-threat">
                            ATTACK SOURCE
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="experiment-hint">
                  At least two institutions must participate.
                </div>
              </section>

              <section className="experiment-panel">
                <div className="experiment-panel-heading">
                  <div>
                    <span>02 / TRAINING</span>

                    <h3>Local training</h3>
                  </div>
                </div>

                <div className="experiment-field-grid">
                  <label className="experiment-field experiment-field-wide">
                    <span>Experiment name</span>

                    <input
                      value={name}
                      maxLength={80}
                      onChange={(event) => setName(event.target.value)}
                    />

                    <small>3–80 characters</small>
                  </label>

                  <label className="experiment-field">
                    <span>Global rounds</span>

                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={rounds}
                      onChange={(event) =>
                        setRounds(Number(event.target.value))
                      }
                    />
                  </label>

                  <label className="experiment-field">
                    <span>Local epochs</span>

                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={localEpochs}
                      onChange={(event) =>
                        setLocalEpochs(Number(event.target.value))
                      }
                    />
                  </label>

                  <label className="experiment-field">
                    <span>Records / client</span>

                    <input
                      type="number"
                      min={1}
                      max={100000000}
                      value={datasetSize}
                      onChange={(event) =>
                        setDatasetSize(Number(event.target.value))
                      }
                    />
                  </label>

                  <label className="experiment-field">
                    <span>Learning rate</span>

                    <input
                      type="number"
                      min="0.0001"
                      max="1"
                      step="0.0001"
                      value={learningRate}
                      onChange={(event) =>
                        setLearningRate(Number(event.target.value))
                      }
                    />
                  </label>
                </div>
              </section>

              <section className="experiment-panel">
                <div className="experiment-panel-heading">
                  <div>
                    <span>03 / AGGREGATION</span>

                    <h3>Global strategy</h3>
                  </div>
                </div>

                <div className="experiment-strategy-list">
                  {aggregationOptions.map((option) => {
                    const active = aggregationStrategy === option.value;

                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={[
                          "experiment-strategy",

                          active ? "experiment-strategy-active" : "",
                        ].join(" ")}
                        onClick={() =>
                          selectAggregationStrategy(option.value)
                        }
                      >
                        <span className="experiment-radio">
                          {active ? "●" : "○"}
                        </span>

                        <div>
                          <strong>{option.name}</strong>

                          <p>{option.description}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section
                className={[
                  "experiment-panel",
                  "experiment-dp-panel",
                  privacyEnabled ? "experiment-dp-enabled" : "",
                ].join(" ")}
              >
                <div className="experiment-panel-heading">
                  <div>
                    <span>04 / PRIVACY</span>

                    <h3>Differential privacy</h3>
                  </div>

                  <span
                    className={[
                      "experiment-privacy-state",
                      privacyEnabled ? "experiment-privacy-enabled" : "",
                    ].join(" ")}
                  >
                    {privacyEnabled ? "ENABLED" : "OFF"}
                  </span>
                </div>

                <p className="experiment-panel-description">
                  Clip each local model delta and add Gaussian noise before the
                  update leaves the browser.
                </p>

                <div className="experiment-privacy-toggle">
                  <div>
                    <strong>Protect submitted updates</strong>

                    <p>
                      Raw records remain local as before. Privacy noise is
                      applied only to trained model parameters.
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-pressed={privacyEnabled}
                    className={privacyEnabled ? "active" : ""}
                    onClick={() => setPrivacyEnabled((current) => !current)}
                  >
                    {privacyEnabled ? "ON" : "OFF"}
                  </button>
                </div>

                {privacyEnabled && (
                  <div className="experiment-privacy-config">
                    <div className="experiment-privacy-fields">
                      <label className="experiment-field">
                        <span>Clipping norm</span>

                        <input
                          type="number"
                          min="0.0001"
                          step="any"
                          value={clippingNorm}
                          onChange={(event) =>
                            setClippingNorm(Number(event.target.value))
                          }
                        />

                        <small>Maximum L2 norm of the local model delta.</small>
                      </label>

                      <label className="experiment-field">
                        <span>Noise multiplier</span>

                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={noiseMultiplier}
                          onChange={(event) =>
                            setNoiseMultiplier(Number(event.target.value))
                          }
                        />

                        <small>
                          Gaussian noise relative to the clipping norm.
                        </small>
                      </label>

                      <label className="experiment-field">
                        <span>Delta</span>

                        <input
                          type="number"
                          min="0.000000001"
                          max="0.999999999"
                          step="any"
                          value={privacyDelta}
                          onChange={(event) =>
                            setPrivacyDelta(Number(event.target.value))
                          }
                        />

                        <small>Failure probability used by the estimate.</small>
                      </label>
                    </div>

                    <div className="experiment-privacy-estimate">
                      <div>
                        <span>ε / RELEASE</span>

                        <strong>
                          {privacyEpsilon === null
                            ? noiseMultiplier === 0
                              ? "No estimate"
                              : "—"
                            : privacyEpsilon.toFixed(2)}
                        </strong>
                      </div>

                      <div>
                        <span>δ</span>

                        <strong>{privacyDelta}</strong>
                      </div>

                      <p>
                        Educational single-release Gaussian estimate. This is
                        not a multi-round production privacy accountant.
                      </p>
                    </div>
                  </div>
                )}
              </section>

              <section
                className={[
                  "experiment-panel",
                  "experiment-dp-panel",
                  secureAggregationEnabled ? "experiment-dp-enabled" : "",
                ].join(" ")}
              >
                <div className="experiment-panel-heading">
                  <div>
                    <span>05 / SECURE AGGREGATION</span>

                    <h3>Masked model updates</h3>
                  </div>

                  <span
                    className={[
                      "experiment-privacy-state",
                      secureAggregationEnabled
                        ? "experiment-privacy-enabled"
                        : "",
                    ].join(" ")}
                  >
                    {secureAggregationEnabled ? "ENABLED" : "OFF"}
                  </span>
                </div>

                <p className="experiment-panel-description">
                  Pairwise masks hide individual model parameters from
                  coordinator-facing update inspection while preserving the
                  combined FedAvg result.
                </p>

                <div className="experiment-privacy-toggle">
                  <div>
                    <strong>Mask individual contributions</strong>

                    <p>
                      Available with FedAvg only. Sample counts and training
                      metrics remain visible.
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-pressed={secureAggregationEnabled}
                    className={secureAggregationEnabled ? "active" : ""}
                    disabled={aggregationStrategy !== "fedavg"}
                    onClick={() =>
                      setSecureAggregationEnabled((current) => !current)
                    }
                  >
                    {secureAggregationEnabled ? "ON" : "OFF"}
                  </button>
                </div>

                {aggregationStrategy !== "fedavg" && (
                  <p className="experiment-panel-description">
                    Secure aggregation currently requires FedAvg because
                    Coordinate Median and Trimmed Mean need individual model
                    coordinates.
                  </p>
                )}

                {secureAggregationEnabled && (
                  <div className="experiment-privacy-config">
                    <label className="experiment-field">
                      <span>Mask scale</span>

                      <input
                        type="number"
                        min="0.0001"
                        step="any"
                        value={secureAggregationMaskScale}
                        onChange={(event) =>
                          setSecureAggregationMaskScale(
                            Number(event.target.value),
                          )
                        }
                      />

                      <small>
                        Scale of the educational pairwise masks applied in
                        sample-weighted contribution space.
                      </small>
                    </label>

                    <p className="experiment-panel-description">
                      Educational browser simulation. This does not implement
                      production cryptographic key exchange or dropout
                      recovery.
                    </p>
                  </div>
                )}
              </section>

              <section className="experiment-panel experiment-attack-panel">
                <div className="experiment-panel-heading">
                  <div>
                    <span>06 / ADVERSARIAL LAB</span>

                    <h3>Model poisoning</h3>
                  </div>

                  <span
                    className={[
                      "experiment-threat-state",

                      attackEnabled ? "experiment-threat-enabled" : "",
                    ].join(" ")}
                  >
                    {attackEnabled ? "ARMED" : "OFF"}
                  </span>
                </div>

                <div className="experiment-attack-types">
                  <button
                    type="button"
                    className={attackType === "none" ? "active" : ""}
                    onClick={() => setAttackType("none")}
                  >
                    No attack
                  </button>

                  <button
                    type="button"
                    className={attackType === "scale" ? "active danger" : ""}
                    onClick={() => setAttackType("scale")}
                  >
                    Scale
                  </button>

                  <button
                    type="button"
                    className={
                      attackType === "sign_flip" ? "active danger" : ""
                    }
                    onClick={() => setAttackType("sign_flip")}
                  >
                    Sign flip
                  </button>
                </div>

                {attackEnabled && (
                  <div className="experiment-attack-config">
                    <label className="experiment-field">
                      <span>Malicious client</span>

                      <select
                        value={attacker}
                        onChange={(event) =>
                          setAttacker(
                            event.target.value as InstitutionProfileName,
                          )
                        }
                      >
                        {selectedBanks.map((bank) => (
                          <option
                            key={bank.institution}
                            value={bank.institution}
                          >
                            {bank.organization}
                          </option>
                        ))}
                      </select>
                    </label>

                    {attackType === "scale" && (
                      <label className="experiment-field">
                        <span>Amplification factor</span>

                        <input
                          type="number"
                          min="1.01"
                          step="any"
                          value={scaleFactor}
                          onChange={(event) =>
                            setScaleFactor(Number(event.target.value))
                          }
                        />
                      </label>
                    )}

                    <div className="experiment-attack-warning">
                      <span>!</span>

                      <p>
                        The client trains normally. Its model parameters are
                        manipulated only immediately before submission.
                      </p>
                    </div>
                  </div>
                )}
              </section>
            </div>

            <aside className="experiment-summary">
              <div className="experiment-summary-header">
                <span>LAUNCH PROFILE</span>

                <strong>Ready check</strong>
              </div>

              <div className="experiment-summary-name">
                <span>EXPERIMENT</span>

                <strong>{name.trim() || "Untitled experiment"}</strong>
              </div>

              <div className="experiment-summary-list">
                <div>
                  <span>Participants</span>

                  <strong>{selectedInstitutions.length}</strong>
                </div>

                <div>
                  <span>Global rounds</span>

                  <strong>{rounds}</strong>
                </div>

                <div>
                  <span>Local epochs</span>

                  <strong>{localEpochs}</strong>
                </div>

                <div>
                  <span>Records</span>

                  <strong>{totalLocalRecords}</strong>
                </div>

                <div>
                  <span>Learning rate</span>

                  <strong>{learningRate}</strong>
                </div>

                <div>
                  <span>Aggregation</span>

                  <strong>{aggregationStrategy}</strong>
                </div>

                <div>
                  <span>Differential privacy</span>

                  <strong className={privacyEnabled ? "summary-privacy" : ""}>
                    {privacyEnabled ? "Enabled" : "Disabled"}
                  </strong>
                </div>

                <div>
                  <span>Secure aggregation</span>

                  <strong
                    className={
                      secureAggregationEnabled ? "summary-privacy" : ""
                    }
                  >
                    {secureAggregationEnabled
                      ? `Enabled · ×${secureAggregationMaskScale}`
                      : "Disabled"}
                  </strong>
                </div>

                <div>
                  <span>Attack</span>

                  <strong className={attackEnabled ? "summary-danger" : ""}>
                    {attackType === "none"
                      ? "Disabled"
                      : attackType === "scale"
                        ? `Scale ×${scaleFactor}`
                        : "Sign flip"}
                  </strong>
                </div>
              </div>

              <div className="experiment-privacy-note">
                <span className="experiment-lock">◇</span>

                <div>
                  <strong>Raw data stays local</strong>

                  <p>Only model updates cross the federation boundary.</p>
                </div>
              </div>

              <button
                className="experiment-launch"
                type="submit"
                disabled={launchDisabled}
              >
                Start federation
                <span>→</span>
              </button>
            </aside>
          </div>
        </form>
      </main>
    </div>
  );
}

export default ExperimentCreation;
