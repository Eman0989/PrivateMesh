import { useState } from "react";

import PrivateMeshSplash from "./components/splash/PrivateMeshSplash";
import ExperimentCreation from "./components/experiments/ExperimentCreation";
import ExperimentHistory from "./components/experiments/ExperimentHistory";
import ExperimentReplayComparison from "./components/replay/ExperimentReplayComparison";
import FederationVisualization from "./components/federation/FederationVisualization";
import ResultsDashboard from "./components/results/ResultsDashboard";
import type {
  MultiClientSimulationOptions,
  MultiClientSimulationResult,
} from "./simulation/multiClientSimulation";

import "./App.css";

type ParticipantStatus = "honest" | "malicious";

interface Participant {
  initials: string;
  institution: string;
  samples: number;
  fraudRate: string;
  status: ParticipantStatus;
}

interface DefenseResult {
  name: string;
  key: string;
  drift: string;
  reduction: string;
  relativeWidth: number;
  status: "exposed" | "protected";
}

const participants: Participant[] = [
  {
    initials: "N",
    institution: "Northstar Bank",
    samples: 64,
    fraudRate: "4.69%",
    status: "honest",
  },
  {
    initials: "A",
    institution: "Atlas Bank",
    samples: 64,
    fraudRate: "12.50%",
    status: "honest",
  },
  {
    initials: "M",
    institution: "Meridian Bank",
    samples: 64,
    fraudRate: "6.25%",
    status: "honest",
  },
  {
    initials: "N",
    institution: "Nova Bank",
    samples: 64,
    fraudRate: "9.38%",
    status: "malicious",
  },
];

const defenseResults: DefenseResult[] = [
  {
    name: "FedAvg",
    key: "fedavg",
    drift: "2.628212",
    reduction: "Baseline",
    relativeWidth: 100,
    status: "exposed",
  },
  {
    name: "Coordinate Median",
    key: "coordinate_median",
    drift: "0.000715",
    reduction: "99.97%",
    relativeWidth: 0.8,
    status: "protected",
  },
  {
    name: "Trimmed Mean",
    key: "trimmed_mean",
    drift: "0.000715",
    reduction: "99.97%",
    relativeWidth: 0.8,
    status: "protected",
  },
];

function ShieldMark() {
  return (
    <div className="shield-mark" aria-hidden="true">
      <div className="shield-core" />
    </div>
  );
}

function ParticipantCard({ participant }: { participant: Participant }) {
  return (
    <article className={`participant-card participant-${participant.status}`}>
      <div className="participant-top">
        <div className="bank-avatar">{participant.initials}</div>

        <span className={`participant-state state-${participant.status}`}>
          <span className="state-dot" />
          {participant.status}
        </span>
      </div>

      <div>
        <h3>{participant.institution}</h3>
        <p className="participant-type">Browser participant</p>
      </div>

      <div className="participant-stats">
        <div>
          <span>Local samples</span>
          <strong>{participant.samples}</strong>
        </div>

        <div>
          <span>Fraud rate</span>
          <strong>{participant.fraudRate}</strong>
        </div>
      </div>

      {participant.status === "malicious" && (
        <div className="attack-tag">Scale attack ×20</div>
      )}
    </article>
  );
}

function DefenseRow({ result }: { result: DefenseResult }) {
  return (
    <div className="defense-row">
      <div className="defense-heading">
        <div>
          <strong>{result.name}</strong>
          <span>{result.key}</span>
        </div>

        <span className={`defense-status defense-${result.status}`}>
          {result.status === "exposed"
            ? "Attack propagated"
            : "Attack suppressed"}
        </span>
      </div>

      <div className="drift-track">
        <div
          className={`drift-fill drift-${result.status}`}
          style={{
            width: `${Math.max(result.relativeWidth, 0.8)}%`,
          }}
        />
      </div>

      <div className="defense-metrics">
        <span>
          L2 global-model drift
          <strong>{result.drift}</strong>
        </span>

        <span>
          Reduction vs FedAvg
          <strong>{result.reduction}</strong>
        </span>
      </div>
    </div>
  );
}

function App() {
  const [showSplash, setShowSplash] = useState(true);

  const [view, setView] = useState<
    "overview" | "history" | "replay" | "experiment" | "federation" | "results"
  >("overview");

  const [replayExperimentId, setReplayExperimentId] = useState<string | null>(
    null,
  );

  const [federationOptions, setFederationOptions] =
    useState<MultiClientSimulationOptions | null>(null);

  const [completedResult, setCompletedResult] =
    useState<MultiClientSimulationResult | null>(null);

  if (showSplash) {
    return <PrivateMeshSplash onComplete={() => setShowSplash(false)} />;
  }

  if (view === "history") {
    return (
      <ExperimentHistory
        onBack={() => setView("overview")}
        onNewExperiment={() => setView("experiment")}
        onReplayExperiment={(experimentId) => {
          setReplayExperimentId(experimentId);
          setView("replay");
        }}
      />
    );
  }

  if (view === "replay" && replayExperimentId) {
    return (
      <ExperimentReplayComparison
        experimentId={replayExperimentId}
        onBack={() => setView("history")}
      />
    );
  }

  if (view === "experiment") {
    return (
      <ExperimentCreation
        onBack={() => setView("overview")}
        onLaunch={(options) => {
          setCompletedResult(null);
          setFederationOptions(options);
          setView("federation");
        }}
      />
    );
  }

  if (view === "results" && completedResult && federationOptions) {
    return (
      <ResultsDashboard
        result={completedResult}
        options={federationOptions}
        onOverview={() => setView("overview")}
        onNewExperiment={() => {
          setCompletedResult(null);
          setView("experiment");
        }}
      />
    );
  }

  if (view === "federation" && federationOptions) {
    return (
      <FederationVisualization
        options={federationOptions}
        onBack={() => setView("experiment")}
        onOverview={() => setView("overview")}
        onComplete={setCompletedResult}
        onResults={() => setView("results")}
        resultsAvailable={completedResult !== null}
      />
    );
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
          <button
            className="nav-item nav-active"
            type="button"
            aria-current="page"
          >
            <span className="nav-glyph">01</span>
            Overview
          </button>

          <button
            className="nav-item"
            type="button"
            onClick={() => setView("history")}
          >
            <span className="nav-glyph">02</span>
            Experiments
          </button>

          <button
            className="nav-item"
            type="button"
            aria-controls="participants"
            onClick={() =>
              document
                .getElementById("participants")
                ?.scrollIntoView({ block: "start" })
            }
          >
            <span className="nav-glyph">03</span>
            Participants
          </button>

          <button
            className="nav-item"
            type="button"
            aria-controls="defenses"
            onClick={() =>
              document
                .getElementById("defenses")
                ?.scrollIntoView({ block: "start" })
            }
          >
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
            <span>v1.0.0</span>
          </div>
        </div>
      </aside>

      <main className="dashboard">
        <header className="topbar">
          <div>
            <span className="eyebrow">FEDERATED SECURITY</span>
            <h1>Defense benchmark</h1>
          </div>

          <div className="topbar-actions">
            <span className="system-status">
              <span className="status-light" />
              Lab online
            </span>

            <button
              className="run-button"
              type="button"
              onClick={() => setView("experiment")}
            >
              Run experiment
            </button>
          </div>
        </header>

        <section className="hero-panel">
          <div className="hero-copy">
            <span className="hero-kicker">LATEST VALIDATED RUN</span>

            <h2>
              One poisoned client.
              <br />
              Three aggregation strategies.
            </h2>

            <p>
              Compare how a ×20 model poisoning attack propagates through a
              four-bank federation while every institution keeps its raw
              transaction data local.
            </p>

            <div className="scenario-tags">
              <span>4 browser clients</span>
              <span>2 rounds</span>
              <span>256 samples / round</span>
              <span className="danger-tag">Nova ×20</span>
            </div>
          </div>

          <div className="hero-visual">
            <div className="mesh-orbit orbit-one" />
            <div className="mesh-orbit orbit-two" />

            <div className="mesh-node node-top">N</div>
            <div className="mesh-node node-left">A</div>
            <div className="mesh-node node-bottom">M</div>
            <div className="mesh-node node-right malicious-node">N</div>

            <div className="aggregator-core">
              <span>GLOBAL</span>
              <strong>MODEL</strong>
            </div>
          </div>
        </section>

        <section className="metric-grid">
          <article className="metric-card">
            <span className="metric-label">FEDAVG DRIFT</span>

            <strong>2.628</strong>

            <p>Model parameters shifted significantly under attack.</p>

            <span className="metric-signal signal-danger">
              Vulnerable baseline
            </span>
          </article>

          <article className="metric-card">
            <span className="metric-label">BEST REDUCTION</span>

            <strong>
              99.97
              <small>%</small>
            </strong>

            <p>Robust aggregation almost eliminated poisoned drift.</p>

            <span className="metric-signal signal-safe">Defense effective</span>
          </article>

          <article className="metric-card">
            <span className="metric-label">PARTICIPANTS</span>

            <strong>4</strong>

            <p>Independent browser clients contributed local updates.</p>

            <span className="metric-signal signal-neutral">
              3 honest · 1 malicious
            </span>
          </article>

          <article className="metric-card">
            <span className="metric-label">RAW DATA SENT</span>

            <strong>
              0<small>B</small>
            </strong>

            <p>Only trained model parameters reached the API.</p>

            <span className="metric-signal signal-safe">Privacy preserved</span>
          </article>
        </section>

        <section className="dashboard-grid">
          <article id="defenses" className="panel defense-panel">
            <div className="panel-header">
              <div>
                <span className="section-label">DEFENSE ANALYSIS</span>
                <h2>Global-model drift</h2>
              </div>

              <div className="comparison-legend">
                <span>
                  <i className="legend-dot legend-danger" />
                  exposed
                </span>
                <span>
                  <i className="legend-dot legend-safe" />
                  protected
                </span>
              </div>
            </div>

            <p className="panel-description">
              Distance between each clean final global model and the
              corresponding poisoned model.
            </p>

            <div className="defense-list">
              {defenseResults.map((result) => (
                <DefenseRow key={result.key} result={result} />
              ))}
            </div>
          </article>

          <article className="panel attack-panel">
            <div className="panel-header">
              <div>
                <span className="section-label">ACTIVE THREAT</span>
                <h2>Model poisoning</h2>
              </div>

              <span className="threat-level">HIGH</span>
            </div>

            <div className="attack-source">
              <div className="attack-source-icon">N</div>

              <div>
                <span>Malicious participant</span>
                <strong>Nova Bank</strong>
              </div>
            </div>

            <div className="attack-details">
              <div>
                <span>Attack type</span>
                <strong>Scale</strong>
              </div>

              <div>
                <span>Amplification</span>
                <strong>×20</strong>
              </div>

              <div>
                <span>Target</span>
                <strong>Model parameters</strong>
              </div>
            </div>

            <div className="attack-note">
              Local training completes normally. The outgoing weights and bias
              are amplified immediately before submission.
            </div>
          </article>
        </section>

        <section id="participants" className="participants-section">
          <div className="section-heading">
            <div>
              <span className="section-label">FEDERATION</span>
              <h2>Browser participants</h2>
            </div>

            <span className="round-status">Round 2 / 2 complete</span>
          </div>

          <div className="participant-grid">
            {participants.map((participant) => (
              <ParticipantCard
                key={participant.institution}
                participant={participant}
              />
            ))}
          </div>
        </section>

        <section className="privacy-strip">
          <div className="privacy-strip-copy">
            <span className="lock-symbol">◇</span>

            <div>
              <strong>Privacy boundary intact</strong>
              <p>
                256 synthetic transaction records were processed locally across
                four browser clients.
              </p>
            </div>
          </div>

          <div className="privacy-flow">
            <span>Local dataset</span>
            <b>→</b>
            <span>Local training</span>
            <b>→</b>
            <span>Model update</span>
            <b>→</b>
            <span>Aggregation</span>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
