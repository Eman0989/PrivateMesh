import { type FormEvent, useMemo, useState } from "react";

import type { InstitutionProfileName } from "../../ml/types";

import {
  runMultiClientSimulation,
  SIMULATION_BANKS,
  type MultiClientSimulationResult,
  type SimulationAggregationStrategy,
} from "../../simulation/multiClientSimulation";

import "./ExperimentCreation.css";

type AttackType = "none" | "scale" | "sign_flip";

interface ExperimentCreationProps {
  onBack: () => void;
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

function ExperimentCreation({ onBack }: ExperimentCreationProps) {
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

  const [runState, setRunState] = useState<
    "idle" | "running" | "success" | "error"
  >("idle");

  const [errorMessage, setErrorMessage] = useState("");

  const [result, setResult] = useState<MultiClientSimulationResult | null>(
    null,
  );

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

  const launchDisabled =
    runState === "running" ||
    selectedInstitutions.length < 2 ||
    name.trim().length < 3 ||
    rounds < 1 ||
    localEpochs < 1 ||
    learningRate <= 0 ||
    learningRate > 1 ||
    (attackType === "scale" && scaleFactor <= 1);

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (launchDisabled) {
      return;
    }

    setRunState("running");
    setErrorMessage("");
    setResult(null);

    try {
      const simulationResult = await runMultiClientSimulation(undefined, {
        experimentName: name.trim(),

        institutions: selectedInstitutions,

        rounds,

        datasetSize,

        localEpochs,

        learningRate,

        aggregationStrategy,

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

      setResult(simulationResult);

      setRunState("success");
    } catch (error) {
      setRunState("error");

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "The federation could not be started.",
      );
    }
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
                      step="0.001"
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
                        onClick={() => setAggregationStrategy(option.value)}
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

              <section className="experiment-panel experiment-attack-panel">
                <div className="experiment-panel-heading">
                  <div>
                    <span>04 / ADVERSARIAL LAB</span>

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
                          step="1"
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
                {runState === "running"
                  ? "Running federation…"
                  : "Start federation"}

                <span>→</span>
              </button>

              {runState === "error" && (
                <div className="experiment-run-message experiment-run-error">
                  <strong>Launch failed</strong>

                  <span>{errorMessage}</span>
                </div>
              )}

              {runState === "success" && result && (
                <div className="experiment-run-message experiment-run-success">
                  <strong>Federation complete</strong>

                  <span>
                    {result.clients.length} clients · {result.rounds.length}{" "}
                    rounds
                  </span>

                  <small>Experiment {result.experiment.id.slice(0, 8)}</small>
                </div>
              )}
            </aside>
          </div>
        </form>
      </main>
    </div>
  );
}

export default ExperimentCreation;
