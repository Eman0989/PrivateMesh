import { useEffect, useState } from "react";

import {
  PrivateMeshClient,
  type Experiment,
  type ExperimentStatus,
} from "../../api/privateMeshClient";

import "./ExperimentHistory.css";

type ExperimentHistoryClient = Pick<PrivateMeshClient, "listExperiments">;

interface ExperimentHistoryProps {
  onBack: () => void;
  onNewExperiment: () => void;
  onReplayExperiment: (experimentId: string) => void;
  api?: ExperimentHistoryClient;
}

type LoadState = "loading" | "ready" | "error";

const defaultApi = new PrivateMeshClient();

function ShieldMark() {
  return (
    <div className="shield-mark" aria-hidden="true">
      <div className="shield-core" />
    </div>
  );
}

function strategyLabel(strategy: Experiment["aggregation_strategy"]): string {
  switch (strategy) {
    case "coordinate_median":
      return "Coordinate Median";

    case "trimmed_mean":
      return "Trimmed Mean";

    default:
      return "FedAvg";
  }
}

function statusLabel(status: ExperimentStatus): string {
  switch (status) {
    case "waiting_for_clients":
      return "Waiting for clients";

    default:
      return status.charAt(0).toUpperCase() + status.slice(1);
  }
}

function formatTimestamp(value: string): string {
  const timestamp = new Date(value);

  if (Number.isNaN(timestamp.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp);
}

function ExperimentHistory({
  onBack,
  onNewExperiment,
  onReplayExperiment,
  api = defaultApi,
}: ExperimentHistoryProps) {
  const [experiments, setExperiments] = useState<Experiment[]>([]);

  const [loadState, setLoadState] = useState<LoadState>("loading");

  const [errorMessage, setErrorMessage] = useState("");

  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let active = true;

    api
      .listExperiments()
      .then((records) => {
        if (!active) {
          return;
        }

        setExperiments(records);
        setLoadState("ready");
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Experiment history could not be loaded.",
        );

        setLoadState("error");
      });

    return () => {
      active = false;
    };
  }, [api, retryToken]);

  const completedCount = experiments.filter(
    ({ status }) => status === "completed",
  ).length;

  const activeCount = experiments.filter(
    ({ status }) => status === "running" || status === "waiting_for_clients",
  ).length;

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

      <main className="dashboard history-dashboard">
        <header className="topbar history-topbar">
          <div>
            <span className="eyebrow">FEDERATION CONTROL</span>

            <h1>Experiment history</h1>
          </div>

          <button
            className="history-primary-button"
            type="button"
            onClick={onNewExperiment}
          >
            + New experiment
          </button>
        </header>

        <section className="history-hero">
          <div>
            <span className="history-kicker">PERSISTENT LAB RECORD</span>

            <h2>Every federation run, preserved locally.</h2>

            <p>
              Review durable experiment metadata without exposing browser-local
              datasets or raw client updates.
            </p>
          </div>

          <div className="history-summary">
            <div>
              <span>Total</span>
              <strong>
                {loadState === "ready" ? experiments.length : "—"}
              </strong>
            </div>

            <div>
              <span>Completed</span>
              <strong>{loadState === "ready" ? completedCount : "—"}</strong>
            </div>

            <div>
              <span>Active</span>
              <strong>{loadState === "ready" ? activeCount : "—"}</strong>
            </div>
          </div>
        </section>

        <section className="history-section">
          <div className="history-section-heading">
            <div>
              <span>EXPERIMENTS</span>
              <h2>Recorded federations</h2>
            </div>

            {loadState === "ready" && (
              <span className="history-record-count">
                {experiments.length} persisted
              </span>
            )}
          </div>

          {loadState === "loading" && (
            <div className="history-state-card" role="status">
              <span className="history-loader" />

              <strong>Loading experiment history</strong>

              <p>Reading durable experiment records from PrivateMesh.</p>
            </div>
          )}

          {loadState === "error" && (
            <div
              className="history-state-card history-state-error"
              role="alert"
            >
              <strong>History unavailable</strong>

              <p>{errorMessage}</p>

              <button
                type="button"
                onClick={() => setRetryToken((current) => current + 1)}
              >
                Retry
              </button>
            </div>
          )}

          {loadState === "ready" && experiments.length === 0 && (
            <div className="history-state-card">
              <strong>No experiments yet</strong>

              <p>
                Run your first federation and it will appear here automatically.
              </p>

              <button type="button" onClick={onNewExperiment}>
                Create experiment
              </button>
            </div>
          )}

          {loadState === "ready" && experiments.length > 0 && (
            <div className="history-list">
              {experiments.map((experiment) => (
                <article className="history-card" key={experiment.id}>
                  <div className="history-card-heading">
                    <div>
                      <span className="history-card-kicker">
                        FEDERATED EXPERIMENT
                      </span>

                      <h3>{experiment.name}</h3>
                    </div>

                    <span
                      className={
                        "history-status " +
                        `history-status-${experiment.status}`
                      }
                    >
                      {statusLabel(experiment.status)}
                    </span>
                  </div>

                  <p className="history-description">
                    {experiment.description ??
                      "No experiment description was provided."}
                  </p>

                  <div className="history-metadata">
                    <div>
                      <span>Created</span>

                      <strong>{formatTimestamp(experiment.created_at)}</strong>
                    </div>

                    <div>
                      <span>Aggregation</span>

                      <strong>
                        {strategyLabel(experiment.aggregation_strategy)}
                      </strong>
                    </div>

                    <div>
                      <span>Rounds</span>

                      <strong>{experiment.rounds}</strong>
                    </div>

                    <div>
                      <span>Minimum clients</span>

                      <strong>{experiment.minimum_clients}</strong>
                    </div>
                  </div>

                  <div className="history-card-footer">
                    <div className="history-protection-flags">
                      <span
                        className={
                          experiment.differential_privacy_enabled
                            ? "history-flag history-flag-enabled"
                            : "history-flag"
                        }
                      >
                        Differential privacy{" "}
                        {experiment.differential_privacy_enabled ? "on" : "off"}
                      </span>

                      <span
                        className={
                          experiment.secure_aggregation_enabled
                            ? "history-flag history-flag-enabled"
                            : "history-flag"
                        }
                      >
                        Secure aggregation{" "}
                        {experiment.secure_aggregation_enabled ? "on" : "off"}
                      </span>
                    </div>

                    <div className="history-card-actions">
                      <button
                        className="history-replay-button"
                        type="button"
                        onClick={() => onReplayExperiment(experiment.id)}
                      >
                        Replay
                      </button>

                      <code className="history-id">{experiment.id}</code>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default ExperimentHistory;
