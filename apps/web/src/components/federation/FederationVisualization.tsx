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

type ServerLifecycleEventType =
  | "experiment_created"
  | "experiment_started"
  | "client_registered"
  | "client_ready"
  | "round_started"
  | "client_training"
  | "client_submitted"
  | "aggregation_started"
  | "round_completed"
  | "experiment_completed"
  | "experiment_failed";

interface ServerExperimentEvent {
  sequence: number;
  experiment_id: string;
  type: ServerLifecycleEventType;
  data: Record<string, unknown>;
  created_at: string;
}

const SERVER_LIFECYCLE_EVENTS: readonly ServerLifecycleEventType[] = [
  "experiment_created",
  "experiment_started",
  "client_registered",
  "client_ready",
  "round_started",
  "client_training",
  "client_submitted",
  "aggregation_started",
  "round_completed",
  "experiment_completed",
  "experiment_failed",
];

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

  const eventSourceRef = useRef<EventSource | null>(null);

  const progressQueueRef = useRef<Promise<void>>(Promise.resolve());

  const clientInstitutionsRef = useRef(
    new Map<string, InstitutionProfileName>(),
  );

  const trainingEventsRef = useRef(new Set<string>());

  const trainingWaitersRef = useRef(new Map<string, () => void>());

  useEffect(() => {
    activeRef.current = true;

    const closeEventStream = () => {
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
    };

    if (startedRef.current) {
      return () => {
        activeRef.current = false;
        closeEventStream();
      };
    }

    startedRef.current = true;

    clientInstitutionsRef.current.clear();
    trainingEventsRef.current.clear();

    const trainingWaiters = trainingWaitersRef.current;

    trainingWaiters.clear();
    progressQueueRef.current = Promise.resolve();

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

    function enqueueProgress(event: FederationProgressEvent): Promise<void> {
      const next = progressQueueRef.current.then(async () => {
        if (!activeRef.current) {
          return;
        }

        await handleProgress(event);
      });

      progressQueueRef.current = next.catch((error) => {
        if (!activeRef.current) {
          return;
        }

        setPhase("error");

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "The live event stream could not be processed.",
        );

        appendFeed("Live event processing stopped", "danger");
      });

      return progressQueueRef.current;
    }

    function resolveInstitution(
      data: Record<string, unknown>,
    ): InstitutionProfileName | null {
      const clientId = typeof data.client_id === "string" ? data.client_id : "";

      if (clientId) {
        const known = clientInstitutionsRef.current.get(clientId);

        if (known) {
          return known;
        }
      }

      const organization =
        typeof data.organization === "string" ? data.organization : "";

      const bank = selectedBanks.find(
        (candidate) => candidate.organization === organization,
      );

      if (!bank) {
        return null;
      }

      if (clientId) {
        clientInstitutionsRef.current.set(clientId, bank.institution);
      }

      return bank.institution;
    }

    function numericValue(value: unknown, fallback: number): number {
      return typeof value === "number" && Number.isFinite(value)
        ? value
        : fallback;
    }

    function nullableNumericValue(value: unknown): number | null {
      return typeof value === "number" && Number.isFinite(value) ? value : null;
    }

    function trainingEventKey(roundId: string, clientId: string): string {
      return `${roundId}:${clientId}`;
    }

    function markTrainingEvent(roundId: string, clientId: string) {
      const key = trainingEventKey(roundId, clientId);

      trainingEventsRef.current.add(key);

      const resolve = trainingWaitersRef.current.get(key);

      if (resolve) {
        resolve();
      }
    }

    function waitForTrainingEvent(
      roundId: string,
      clientId: string,
    ): Promise<void> {
      const key = trainingEventKey(roundId, clientId);

      if (trainingEventsRef.current.has(key)) {
        return Promise.resolve();
      }

      return new Promise((resolve) => {
        let settled = false;

        const finish = () => {
          if (settled) {
            return;
          }

          settled = true;

          trainingWaitersRef.current.delete(key);

          resolve();
        };

        trainingWaitersRef.current.set(key, finish);

        window.setTimeout(finish, 1500);
      });
    }

    function connectEventStream(nextExperimentId: string) {
      closeEventStream();

      const source = new EventSource(
        `/api/v1/experiments/${nextExperimentId}/events`,
      );

      eventSourceRef.current = source;

      const handleServerMessage: EventListener = (rawEvent) => {
        const message = rawEvent as MessageEvent<string>;

        let serverEvent: ServerExperimentEvent;

        try {
          serverEvent = JSON.parse(message.data) as ServerExperimentEvent;
        } catch {
          return;
        }

        if (
          !serverEvent ||
          typeof serverEvent !== "object" ||
          typeof serverEvent.type !== "string" ||
          !serverEvent.data ||
          typeof serverEvent.data !== "object"
        ) {
          return;
        }

        const data = serverEvent.data;

        switch (serverEvent.type) {
          case "experiment_created": {
            void enqueueProgress({
              type: "experiment_created",
              experimentId: serverEvent.experiment_id,
              totalRounds: numericValue(data.rounds, totalRounds),
              institutions: selectedInstitutions,
              aggregationStrategy,
            });

            break;
          }

          case "experiment_started": {
            break;
          }

          case "client_registered": {
            resolveInstitution(data);
            break;
          }

          case "client_ready": {
            const institution = resolveInstitution(data);

            const clientId =
              typeof data.client_id === "string" ? data.client_id : "";

            if (!institution || !clientId) {
              break;
            }

            void enqueueProgress({
              type: "client_ready",
              experimentId: serverEvent.experiment_id,
              clientId,
              institution,
            });

            break;
          }

          case "round_started": {
            const participantIds = Array.isArray(data.participant_client_ids)
              ? data.participant_client_ids.filter(
                  (value): value is string => typeof value === "string",
                )
              : [];

            const mappedInstitutions = participantIds
              .map((clientId) => clientInstitutionsRef.current.get(clientId))
              .filter(
                (institution): institution is InstitutionProfileName =>
                  institution !== undefined,
              );

            void enqueueProgress({
              type: "round_started",
              experimentId: serverEvent.experiment_id,
              roundId: typeof data.round_id === "string" ? data.round_id : "",
              roundNumber: numericValue(data.round_number, 0),
              totalRounds,
              institutions:
                mappedInstitutions.length === participantIds.length
                  ? mappedInstitutions
                  : selectedInstitutions,
            });

            break;
          }

          case "client_training": {
            const institution = resolveInstitution(data);

            const clientId =
              typeof data.client_id === "string" ? data.client_id : "";

            const roundId =
              typeof data.round_id === "string" ? data.round_id : "";

            if (!institution || !clientId || !roundId) {
              break;
            }

            void enqueueProgress({
              type: "client_training",
              experimentId: serverEvent.experiment_id,
              roundId,
              roundNumber: numericValue(data.round_number, 0),
              clientId,
              institution,
              role:
                maliciousInstitution === institution ? "malicious" : "honest",
            });

            markTrainingEvent(roundId, clientId);

            break;
          }

          case "client_submitted": {
            const institution = resolveInstitution(data);

            const clientId =
              typeof data.client_id === "string" ? data.client_id : "";

            const roundId =
              typeof data.round_id === "string" ? data.round_id : "";

            if (!institution || !clientId || !roundId) {
              break;
            }

            void enqueueProgress({
              type: "client_submitted",
              experimentId: serverEvent.experiment_id,
              roundId,
              roundNumber: numericValue(data.round_number, 0),
              clientId,
              institution,
              role:
                maliciousInstitution === institution ? "malicious" : "honest",
            });

            break;
          }

          case "aggregation_started": {
            const roundId =
              typeof data.round_id === "string" ? data.round_id : "";

            void enqueueProgress({
              type: "aggregation_started",
              experimentId: serverEvent.experiment_id,
              roundId,
              roundNumber: numericValue(data.round_number, 0),
              aggregationStrategy,
            });

            break;
          }

          case "round_completed": {
            const roundId =
              typeof data.round_id === "string" ? data.round_id : "";

            void enqueueProgress({
              type: "round_completed",
              experimentId: serverEvent.experiment_id,
              roundId,
              roundNumber: numericValue(data.round_number, 0),
              aggregationStrategy,
              weightedTrainingLoss: nullableNumericValue(
                data.weighted_training_loss,
              ),
              weightedTrainingAccuracy: nullableNumericValue(
                data.weighted_training_accuracy,
              ),
            });

            break;
          }

          case "experiment_completed": {
            void enqueueProgress({
              type: "experiment_completed",
              experimentId: serverEvent.experiment_id,
              totalRounds,
            });

            /*
             * The server intentionally closes its SSE
             * response after this terminal event.
             * Close EventSource here as well so the
             * browser does not reconnect and replay
             * the completed stream.
             */
            source.close();

            if (eventSourceRef.current === source) {
              eventSourceRef.current = null;
            }

            break;
          }

case "experiment_failed": {
  /*
   * Failed experiments are terminal as well.
   * Close the EventSource immediately so the
   * browser does not reconnect after the
   * server closes the failed stream.
   */
  source.close();

  if (eventSourceRef.current === source) {
    eventSourceRef.current = null;
  }

  break;
}
        }
      };

      for (const eventType of SERVER_LIFECYCLE_EVENTS) {
        source.addEventListener(eventType, handleServerMessage);
      }
    }

    void runMultiClientSimulation(undefined, {
      ...options,

      /*
       * Lifecycle state now comes from FastAPI SSE.
       * The browser callback is retained only for:
       *
       * 1. receiving the experiment ID so the stream
       *    can be opened immediately; and
       * 2. the local poisoning event, which the
       *    coordination server cannot observe.
       */
      onProgress: async (event) => {
        if (!activeRef.current) {
          return;
        }

        if (event.type === "experiment_created") {
          setExperimentId(event.experimentId);

          connectEventStream(event.experimentId);

          return;
        }

        if (event.type === "client_attacked") {
          await waitForTrainingEvent(event.roundId, event.clientId);

          await enqueueProgress(event);
        }
      },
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

        closeEventStream();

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

      closeEventStream();

      trainingWaiters.clear();
    };
  }, [
    aggregationStrategy,
    maliciousInstitution,
    onComplete,
    options,
    selectedBanks,
    selectedInstitutions,
    totalRounds,
  ]);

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
