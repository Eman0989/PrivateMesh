import { useEffect, useMemo, useRef, useState } from "react";

import type { InstitutionProfileName } from "../../ml/types";

import {
  runMultiClientSimulation,
  SIMULATION_BANKS,
  type FederationProgressEvent,
  type MultiClientSimulationOptions,
  type MultiClientSimulationResult,
} from "../../simulation/multiClientSimulation";

import "./FederationVisualization.css";

type ParticipantVisualStatus =
  "waiting" | "ready" | "training" | "submitted" | "poisoned" | "complete";

type FederationPhase =
  "connecting" | "training" | "aggregating" | "complete" | "error";

type FeedTone = "normal" | "success" | "danger";

interface FeedEntry {
  id: number;
  message: string;
  tone: FeedTone;
}

interface Position {
  x: number;
  y: number;
}

interface FederationVisualizationProps {
  options: MultiClientSimulationOptions;
  onBack: () => void;
  onOverview: () => void;
  onComplete: (result: MultiClientSimulationResult) => void;
  onResults: () => void;
  resultsAvailable: boolean;
}

const EVENT_DELAY: Record<FederationProgressEvent["type"], number> = {
  experiment_created: 180,
  client_ready: 90,
  round_started: 180,
  client_training: 130,
  client_attacked: 280,
  client_submitted: 100,
  aggregation_started: 300,
  round_completed: 220,
  experiment_completed: 0,
};

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

function bankName(institution: InstitutionProfileName): string {
  return (
    SIMULATION_BANKS.find((bank) => bank.institution === institution)
      ?.organization ?? institution
  );
}

function strategyLabel(
  strategy: "fedavg" | "coordinate_median" | "trimmed_mean",
): string {
  if (strategy === "coordinate_median") {
    return "Coordinate Median";
  }

  if (strategy === "trimmed_mean") {
    return "Trimmed Mean";
  }

  return "FedAvg";
}

function statusLabel(status: ParticipantVisualStatus): string {
  switch (status) {
    case "ready":
      return "READY";

    case "training":
      return "LOCAL TRAINING";

    case "submitted":
      return "UPDATE SENT";

    case "poisoned":
      return "POISONED UPDATE";

    case "complete":
      return "COMPLETE";

    default:
      return "CONNECTING";
  }
}

function positionsForCount(count: number): Position[] {
  if (count === 2) {
    return [
      {
        x: 16,
        y: 50,
      },
      {
        x: 84,
        y: 50,
      },
    ];
  }

  if (count === 3) {
    return [
      {
        x: 16,
        y: 28,
      },
      {
        x: 16,
        y: 72,
      },
      {
        x: 84,
        y: 50,
      },
    ];
  }

  return [
    {
      x: 16,
      y: 28,
    },
    {
      x: 16,
      y: 72,
    },
    {
      x: 84,
      y: 28,
    },
    {
      x: 84,
      y: 72,
    },
  ];
}

function phaseLabel(phase: FederationPhase): string {
  switch (phase) {
    case "training":
      return "LOCAL TRAINING";

    case "aggregating":
      return "AGGREGATING";

    case "complete":
      return "FEDERATION COMPLETE";

    case "error":
      return "FEDERATION ERROR";

    default:
      return "CONNECTING CLIENTS";
  }
}

function ShieldMark() {
  return (
    <div className="shield-mark" aria-hidden="true">
      <div className="shield-core" />
    </div>
  );
}

function FederationVisualization({
  options,
  onBack,
  onOverview,
  onComplete,
  onResults,
  resultsAvailable,
}: FederationVisualizationProps) {
  const selectedInstitutions = useMemo(
    () =>
      options.institutions
        ? [...options.institutions]
        : SIMULATION_BANKS.map(({ institution }) => institution),
    [options.institutions],
  );

  const selectedBanks = useMemo(
    () =>
      SIMULATION_BANKS.filter(({ institution }) =>
        selectedInstitutions.includes(institution),
      ),
    [selectedInstitutions],
  );

  const positions = useMemo(
    () => positionsForCount(selectedBanks.length),
    [selectedBanks.length],
  );

  const totalRounds = options.rounds ?? 3;

  const aggregationStrategy = options.aggregationStrategy ?? "fedavg";

  const maliciousInstitution = options.attack?.institution ?? null;

  const [participantStatuses, setParticipantStatuses] = useState<
    Partial<Record<InstitutionProfileName, ParticipantVisualStatus>>
  >(() =>
    Object.fromEntries(
      selectedInstitutions.map((institution) => [institution, "waiting"]),
    ),
  );

  const [phase, setPhase] = useState<FederationPhase>("connecting");

  const [currentRound, setCurrentRound] = useState(0);

  const [experimentId, setExperimentId] = useState("");

  const [accuracy, setAccuracy] = useState<number | null>(null);

  const [loss, setLoss] = useState<number | null>(null);

  const [feed, setFeed] = useState<FeedEntry[]>([]);

  const [errorMessage, setErrorMessage] = useState("");

  const startedRef = useRef(false);

  const activeRef = useRef(false);

  const feedIdRef = useRef(0);

  useEffect(() => {
    activeRef.current = true;

    if (startedRef.current) {
      return () => {
        activeRef.current = false;
      };
    }

    startedRef.current = true;

    function appendFeed(message: string, tone: FeedTone = "normal") {
      if (!activeRef.current) {
        return;
      }

      feedIdRef.current += 1;

      const entry: FeedEntry = {
        id: feedIdRef.current,
        message,
        tone,
      };

      setFeed((current) => [entry, ...current].slice(0, 6));
    }

    function setParticipantStatus(
      institution: InstitutionProfileName,
      status: ParticipantVisualStatus,
    ) {
      if (!activeRef.current) {
        return;
      }

      setParticipantStatuses((current) => ({
        ...current,
        [institution]: status,
      }));
    }

    async function handleProgress(event: FederationProgressEvent) {
      if (!activeRef.current) {
        return;
      }

      switch (event.type) {
        case "experiment_created": {
          setExperimentId(event.experimentId);

          setPhase("connecting");

          appendFeed(
            `Experiment ${event.experimentId.slice(0, 8)} created`,
            "success",
          );

          break;
        }

        case "client_ready": {
          setParticipantStatus(event.institution, "ready");

          appendFeed(`${bankName(event.institution)} ready`, "success");

          break;
        }

        case "round_started": {
          setCurrentRound(event.roundNumber);

          setPhase("training");

          setParticipantStatuses((current) => {
            const next = {
              ...current,
            };

            for (const institution of event.institutions) {
              next[institution] = "ready";
            }

            return next;
          });

          appendFeed(`Round ${event.roundNumber} started`);

          break;
        }

        case "client_training": {
          setParticipantStatus(event.institution, "training");

          appendFeed(`${bankName(event.institution)} training locally`);

          break;
        }

        case "client_attacked": {
          setParticipantStatus(event.institution, "poisoned");

          appendFeed(
            `${bankName(event.institution)} manipulated its model update`,
            "danger",
          );

          break;
        }

        case "client_submitted": {
          setParticipantStatus(
            event.institution,
            event.role === "malicious" ? "poisoned" : "submitted",
          );

          appendFeed(
            `${bankName(event.institution)} submitted model parameters`,
            event.role === "malicious" ? "danger" : "normal",
          );

          break;
        }

        case "aggregation_started": {
          setPhase("aggregating");

          appendFeed(
            `${strategyLabel(event.aggregationStrategy)} aggregation started`,
          );

          break;
        }

        case "round_completed": {
          setAccuracy(event.weightedTrainingAccuracy);

          setLoss(event.weightedTrainingLoss);

          appendFeed(
            `Global model updated · round ${event.roundNumber}`,
            "success",
          );

          break;
        }

        case "experiment_completed": {
          setCurrentRound(event.totalRounds);

          setPhase("complete");

          setParticipantStatuses((current) => {
            const next = {
              ...current,
            };

            for (const institution of selectedInstitutions) {
              next[institution] = "complete";
            }

            return next;
          });

          appendFeed("Federation completed successfully", "success");

          break;
        }
      }

      await wait(EVENT_DELAY[event.type]);
    }

    void runMultiClientSimulation(undefined, {
      ...options,
      onProgress: handleProgress,
    })
      .then((result) => {
        if (!activeRef.current) {
          return;
        }

        setExperimentId(result.experiment.id);

        onComplete(result);
      })
      .catch((error) => {
        if (!activeRef.current) {
          return;
        }

        setPhase("error");

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "The federation stopped unexpectedly.",
        );

        appendFeed("Federation stopped", "danger");
      });

    return () => {
      activeRef.current = false;
    };
  }, [options, selectedInstitutions, onComplete]);

  const phaseProgress =
    phase === "complete"
      ? 100
      : totalRounds > 0
        ? Math.min(100, Math.round((currentRound / totalRounds) * 100))
        : 0;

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
          <button className="nav-item" type="button" onClick={onOverview}>
            <span className="nav-glyph">01</span>
            Overview
          </button>

          <button
            className="nav-item nav-active"
            type="button"
            onClick={onBack}
          >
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

      <main className="dashboard federation-dashboard">
        <header className="topbar federation-topbar">
          <div>
            <span className="eyebrow">LIVE FEDERATION</span>

            <h1>Federation visualization</h1>
          </div>

          <div className="federation-topbar-actions">
            <button
              className="federation-edit-button"
              type="button"
              onClick={onBack}
            >
              ← Edit configuration
            </button>

            {phase === "complete" ? (
              <button
                className="federation-edit-button federation-results-button"
                type="button"
                onClick={onResults}
                disabled={!resultsAvailable}
              >
                View results →
              </button>
            ) : null}
          </div>
        </header>

        <section className="federation-run-header">
          <div>
            <span className="federation-run-kicker">ACTIVE EXPERIMENT</span>

            <h2>{options.experimentName ?? "Federated training run"}</h2>

            <p>
              Each institution trains against its local dataset. Only model
              parameters move across the federation boundary.
            </p>
          </div>

          <div
            className={["federation-phase-pill", `phase-${phase}`].join(" ")}
          >
            <span className="federation-phase-dot" />

            {phaseLabel(phase)}
          </div>
        </section>

        <section className="federation-stat-strip">
          <div>
            <span>ROUND</span>

            <strong>
              {currentRound || "—"}
              <small>/ {totalRounds}</small>
            </strong>
          </div>

          <div>
            <span>PARTICIPANTS</span>

            <strong>{selectedBanks.length}</strong>
          </div>

          <div>
            <span>AGGREGATION</span>

            <strong>{strategyLabel(aggregationStrategy)}</strong>
          </div>

          <div>
            <span>RAW DATA SENT</span>

            <strong className="privacy-zero">0 B</strong>
          </div>

          <div>
            <span>ATTACK</span>

            <strong className={maliciousInstitution ? "attack-enabled" : ""}>
              {options.attack
                ? options.attack.attack.type === "scale"
                  ? `Scale ×${options.attack.attack.factor}`
                  : "Sign flip"
                : "Disabled"}
            </strong>
          </div>
        </section>

        <section
          className={["federation-canvas", `federation-phase-${phase}`].join(
            " ",
          )}
          aria-live="polite"
        >
          <div className="federation-canvas-grid" />

          <svg
            className="federation-links"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {selectedBanks.map((bank, index) => {
              const position = positions[index];

              const status = participantStatuses[bank.institution] ?? "waiting";

              const malicious = maliciousInstitution === bank.institution;

              return (
                <line
                  key={bank.institution}
                  x1={position.x}
                  y1={position.y}
                  x2="50"
                  y2="50"
                  className={[
                    "federation-link",

                    status === "training" ? "link-training" : "",

                    status === "submitted" ? "link-submitted" : "",

                    status === "poisoned" ? "link-poisoned" : "",

                    status === "complete" ? "link-complete" : "",

                    malicious ? "link-malicious" : "",
                  ].join(" ")}
                />
              );
            })}
          </svg>

          <div
            className={[
              "federation-core",

              phase === "aggregating" ? "core-aggregating" : "",

              phase === "complete" ? "core-complete" : "",

              phase === "error" ? "core-error" : "",
            ].join(" ")}
          >
            <div className="federation-core-ring ring-one" />
            <div className="federation-core-ring ring-two" />

            <div className="federation-core-inner">
              <span>GLOBAL</span>

              <strong>MODEL</strong>

              <small>
                {phase === "aggregating"
                  ? "AGGREGATING"
                  : phase === "complete"
                    ? "SYNCHRONIZED"
                    : phase === "error"
                      ? "HALTED"
                      : `ROUND ${currentRound || 0}`}
              </small>
            </div>
          </div>

          {selectedBanks.map((bank, index) => {
            const position = positions[index];

            const status = participantStatuses[bank.institution] ?? "waiting";

            const malicious = maliciousInstitution === bank.institution;

            return (
              <div
                key={bank.institution}
                className={[
                  "federation-bank-node",
                  `bank-${status}`,
                  malicious ? "bank-malicious" : "",
                ].join(" ")}
                style={{
                  left: `${position.x}%`,
                  top: `${position.y}%`,
                }}
              >
                <div className="federation-bank-node-top">
                  <span className="federation-bank-monogram">
                    {bank.organization.charAt(0)}
                  </span>

                  <span className="federation-node-led" />
                </div>

                <strong>{bank.organization}</strong>

                <span className="federation-node-status">
                  {statusLabel(status)}
                </span>

                <div className="federation-local-data">
                  <span>LOCAL DATA</span>

                  <strong>{options.datasetSize ?? 256} records</strong>
                </div>

                {malicious && (
                  <div className="federation-malicious-tag">ADVERSARIAL</div>
                )}
              </div>
            );
          })}

          <div className="federation-boundary-note">
            <span>◇</span>

            <div>
              <strong>PRIVACY BOUNDARY</strong>

              <small>MODEL UPDATES ONLY</small>
            </div>
          </div>

          {phase === "error" && (
            <div className="federation-error-overlay">
              <strong>Federation interrupted</strong>

              <span>{errorMessage}</span>

              <button type="button" onClick={onBack}>
                Return to configuration
              </button>
            </div>
          )}
        </section>

        <section className="federation-progress-panel">
          <div className="federation-progress-heading">
            <span>FEDERATION PROGRESS</span>

            <strong>{phaseProgress}%</strong>
          </div>

          <div className="federation-progress-track">
            <div
              className="federation-progress-value"
              style={{
                width: `${phaseProgress}%`,
              }}
            />
          </div>
        </section>

        <div className="federation-bottom-grid">
          <section className="federation-metrics-panel">
            <div className="federation-panel-title">
              <span>GLOBAL MODEL</span>

              <strong>Latest metrics</strong>
            </div>

            <div className="federation-metrics">
              <div>
                <span>TRAINING ACCURACY</span>

                <strong>
                  {accuracy === null ? "—" : `${(accuracy * 100).toFixed(1)}%`}
                </strong>
              </div>

              <div>
                <span>TRAINING LOSS</span>

                <strong>{loss === null ? "—" : loss.toFixed(4)}</strong>
              </div>

              <div>
                <span>EXPERIMENT ID</span>

                <strong className="federation-id-value">
                  {experimentId ? experimentId.slice(0, 12) : "pending"}
                </strong>
              </div>
            </div>
          </section>

          <section className="federation-feed-panel">
            <div className="federation-panel-title">
              <span>EVENT STREAM</span>

              <strong>Live activity</strong>
            </div>

            <div className="federation-feed">
              {feed.length === 0 ? (
                <div className="federation-feed-empty">
                  Waiting for the federation…
                </div>
              ) : (
                feed.map((entry) => (
                  <div
                    key={entry.id}
                    className={[
                      "federation-feed-row",
                      `feed-${entry.tone}`,
                    ].join(" ")}
                  >
                    <span className="feed-marker" />

                    <p>{entry.message}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

export default FederationVisualization;
