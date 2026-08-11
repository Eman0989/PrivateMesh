import { useEffect, useState } from "react";

import {
  PrivateMeshClient,
  type Experiment,
  type ExperimentStatus,
  type RoundStatus,
} from "../../api/privateMeshClient";

import {
  comparePersistedExperimentReplays,
  type PersistedExperimentComparison,
} from "../../replay/persistedExperimentComparison";

import {
  loadPersistedExperimentReplay,
  type PersistedExperimentReplay,
} from "../../replay/persistedExperimentReplay";

import "./ExperimentReplayComparison.css";

type ReplayComparisonClient = Pick<
  PrivateMeshClient,
  "getExperiment" | "listExperiments" | "listRounds" | "getAggregate"
>;

interface ExperimentReplayComparisonProps {
  experimentId: string;
  onBack: () => void;
  api?: ReplayComparisonClient;
}

type LoadState = "loading" | "ready" | "error";

type ComparisonState = "idle" | "loading" | "ready" | "error";

const defaultApi = new PrivateMeshClient();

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

function roundStatusLabel(status: RoundStatus): string {
  const value = status.replaceAll("_", " ");

  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatTimestamp(value: string | null): string {
  if (!value) {
    return "—";
  }

  const timestamp = new Date(value);

  if (Number.isNaN(timestamp.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp);
}

function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }

  return `${(value * 100).toFixed(1)}%`;
}

function formatLoss(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }

  return value.toFixed(4);
}

function formatAccuracyDelta(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }

  const sign = value > 0 ? "+" : "";

  return `${sign}${(value * 100).toFixed(1)} pp`;
}

function formatLossDelta(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }

  const sign = value > 0 ? "+" : "";

  return `${sign}${value.toFixed(4)}`;
}

function formatDistance(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }

  return value.toFixed(4);
}

function ExperimentReplayComparison({
  experimentId,
  onBack,
  api = defaultApi,
}: ExperimentReplayComparisonProps) {
  const [replay, setReplay] = useState<PersistedExperimentReplay | null>(null);

  const [experiments, setExperiments] = useState<Experiment[]>([]);

  const [loadState, setLoadState] = useState<LoadState>("loading");

  const [errorMessage, setErrorMessage] = useState("");

  const [retryToken, setRetryToken] = useState(0);

  const [comparisonTargetId, setComparisonTargetId] = useState("");

  const [comparison, setComparison] =
    useState<PersistedExperimentComparison | null>(null);

  const [comparisonState, setComparisonState] =
    useState<ComparisonState>("idle");

  const [comparisonError, setComparisonError] = useState("");

  useEffect(() => {
    let active = true;

    Promise.all([
      loadPersistedExperimentReplay(api, experimentId),
      api.listExperiments(),
    ])
      .then(([loadedReplay, records]) => {
        if (!active) {
          return;
        }

        setReplay(loadedReplay);

        setExperiments(records);

        setErrorMessage("");

        setLoadState("ready");
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Persisted replay could not be loaded.",
        );

        setLoadState("error");
      });

    return () => {
      active = false;
    };
  }, [api, experimentId, retryToken]);

  const eligibleCandidates = replay
    ? experiments.filter(
        (candidate) =>
          candidate.id !== replay.experiment.id &&
          candidate.model_type === replay.experiment.model_type &&
          candidate.dataset_type === replay.experiment.dataset_type &&
          candidate.status === "completed",
      )
    : [];

  const completedRoundCount =
    replay?.rounds.filter(({ aggregate }) => aggregate !== null).length ?? 0;

  const primaryHasAggregate = completedRoundCount > 0;

  const handleRetry = () => {
    setLoadState("loading");

    setErrorMessage("");

    setRetryToken((value) => value + 1);
  };

  const handleTargetChange = (value: string) => {
    setComparisonTargetId(value);

    setComparison(null);

    setComparisonError("");

    setComparisonState("idle");
  };

  const runComparison = async () => {
    if (!replay || !comparisonTargetId) {
      return;
    }

    setComparisonState("loading");

    setComparisonError("");

    try {
      const targetReplay = await loadPersistedExperimentReplay(
        api,
        comparisonTargetId,
      );

      const result = comparePersistedExperimentReplays(replay, targetReplay);

      setComparison(result);

      setComparisonState("ready");
    } catch (error: unknown) {
      setComparisonError(
        error instanceof Error
          ? error.message
          : "Persisted experiments could not be compared.",
      );

      setComparisonState("error");
    }
  };

  return (
    <div className="replay-dashboard">
      <header className="replay-topbar">
        <div className="replay-brand">
          <div className="replay-brand-mark" aria-hidden="true" />

          <div>
            <strong>PrivateMesh</strong>

            <span>Persisted replay</span>
          </div>
        </div>

        <button
          className="replay-secondary-button"
          type="button"
          onClick={onBack}
        >
          Back to experiments
        </button>
      </header>

      <main className="replay-main">
        {loadState === "loading" && (
          <section className="replay-state-card">
            <span>LOADING REPLAY</span>

            <h2>Reconstructing persisted experiment</h2>

            <p>
              Reading stored rounds and aggregate models without rerunning
              federation.
            </p>
          </section>
        )}

        {loadState === "error" && (
          <section className="replay-state-card">
            <span>REPLAY UNAVAILABLE</span>

            <h2>Persisted experiment could not be loaded</h2>

            <p>{errorMessage}</p>

            <button
              className="replay-primary-button"
              type="button"
              onClick={handleRetry}
            >
              Retry
            </button>
          </section>
        )}

        {loadState === "ready" && replay && (
          <>
            <section className="replay-hero">
              <div>
                <span className="replay-kicker">
                  PERSISTED EXPERIMENT REPLAY
                </span>

                <h1>{replay.experiment.name}</h1>

                <p>
                  Reconstruct stored federation progress from durable round and
                  aggregate records. No local training is rerun.
                </p>
              </div>

              <span
                className={
                  "replay-status-pill " +
                  `replay-status-${replay.experiment.status}`
                }
              >
                {statusLabel(replay.experiment.status)}
              </span>
            </section>

            <section className="replay-stat-grid">
              <article>
                <span>Aggregation</span>

                <strong>
                  {strategyLabel(replay.experiment.aggregation_strategy)}
                </strong>

                <small>Stored experiment strategy</small>
              </article>

              <article>
                <span>Persisted rounds</span>

                <strong>{replay.rounds.length}</strong>

                <small>{completedRoundCount} with aggregates</small>
              </article>

              <article>
                <span>Differential privacy</span>

                <strong>
                  {replay.experiment.differential_privacy_enabled
                    ? "On"
                    : "Off"}
                </strong>

                <small>Stored configuration</small>
              </article>

              <article>
                <span>Secure aggregation</span>

                <strong>
                  {replay.experiment.secure_aggregation_enabled ? "On" : "Off"}
                </strong>

                <small>Stored configuration</small>
              </article>
            </section>

            <section className="replay-panel">
              <div className="replay-panel-heading">
                <div>
                  <span>ROUND REPLAY</span>

                  <h2>Persisted training timeline</h2>
                </div>

                <small>
                  Created {formatTimestamp(replay.experiment.created_at)}
                </small>
              </div>

              {replay.rounds.length === 0 ? (
                <div className="replay-empty">
                  No persisted rounds exist for this experiment yet.
                </div>
              ) : (
                <div className="replay-table-wrap">
                  <table className="replay-table">
                    <thead>
                      <tr>
                        <th>Round</th>

                        <th>State</th>

                        <th>Contributors</th>

                        <th>Samples</th>

                        <th>Accuracy</th>

                        <th>Loss</th>
                      </tr>
                    </thead>

                    <tbody>
                      {replay.rounds.map(({ round, aggregate }) => (
                        <tr key={round.id}>
                          <td>
                            <strong>#{round.round_number}</strong>
                          </td>

                          <td>{roundStatusLabel(round.status)}</td>

                          <td>{aggregate?.contributor_count ?? "—"}</td>

                          <td>{aggregate?.total_sample_count ?? "—"}</td>

                          <td>
                            {formatPercent(
                              aggregate?.weighted_training_accuracy ?? null,
                            )}
                          </td>

                          <td>
                            {formatLoss(
                              aggregate?.weighted_training_loss ?? null,
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="replay-panel">
              <div className="replay-panel-heading">
                <div>
                  <span>PERSISTED COMPARISON</span>

                  <h2>Compare with another completed experiment</h2>
                </div>
              </div>

              <div className="replay-compare-controls">
                <select
                  value={comparisonTargetId}
                  onChange={(event) => handleTargetChange(event.target.value)}
                  disabled={comparisonState === "loading"}
                >
                  <option value="">Choose an experiment</option>

                  {eligibleCandidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name} —{" "}
                      {strategyLabel(candidate.aggregation_strategy)}
                    </option>
                  ))}
                </select>

                <button
                  className="replay-primary-button"
                  type="button"
                  disabled={
                    !comparisonTargetId ||
                    !primaryHasAggregate ||
                    comparisonState === "loading"
                  }
                  onClick={() => void runComparison()}
                >
                  {comparisonState === "loading"
                    ? "Comparing…"
                    : "Compare persisted runs"}
                </button>
              </div>

              {!primaryHasAggregate ? (
                <div className="replay-empty">
                  This experiment has no completed aggregate yet. Comparison
                  becomes available after at least one round is completed.
                </div>
              ) : eligibleCandidates.length === 0 ? (
                <div className="replay-empty">
                  No compatible completed experiments are available for
                  comparison.
                </div>
              ) : null}

              {comparisonState === "error" && (
                <div className="replay-error">{comparisonError}</div>
              )}

              {comparisonState === "ready" && comparison && (
                <>
                  <div className="replay-comparison-heading">
                    <div>
                      <span>LEFT</span>

                      <strong>{comparison.left.experiment.name}</strong>
                    </div>

                    <div>
                      <span>RIGHT</span>

                      <strong>{comparison.right.experiment.name}</strong>
                    </div>
                  </div>

                  <div className="replay-comparison-stats">
                    <article>
                      <span>Accuracy delta</span>

                      <strong>
                        {formatAccuracyDelta(comparison.final.accuracy.delta)}
                      </strong>

                      <small>Right minus left</small>
                    </article>

                    <article>
                      <span>Loss delta</span>

                      <strong>
                        {formatLossDelta(comparison.final.loss.delta)}
                      </strong>

                      <small>Right minus left</small>
                    </article>

                    <article>
                      <span>Final L2 drift</span>

                      <strong>
                        {formatDistance(
                          comparison.final.parameterDivergence.l2Distance,
                        )}
                      </strong>

                      <small>Parameter distance</small>
                    </article>
                  </div>

                  <div className="replay-table-wrap">
                    <table className="replay-table replay-comparison-table">
                      <thead>
                        <tr>
                          <th>Round</th>

                          <th>Left accuracy</th>

                          <th>Right accuracy</th>

                          <th>Δ accuracy</th>

                          <th>Left loss</th>

                          <th>Right loss</th>

                          <th>L2 drift</th>
                        </tr>
                      </thead>

                      <tbody>
                        {comparison.rounds.map((round) => (
                          <tr key={round.roundNumber}>
                            <td>
                              <strong>#{round.roundNumber}</strong>
                            </td>

                            <td>{formatPercent(round.accuracy.left)}</td>

                            <td>{formatPercent(round.accuracy.right)}</td>

                            <td>{formatAccuracyDelta(round.accuracy.delta)}</td>

                            <td>{formatLoss(round.loss.left)}</td>

                            <td>{formatLoss(round.loss.right)}</td>

                            <td>
                              {formatDistance(
                                round.parameterDivergence?.l2Distance ?? null,
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default ExperimentReplayComparison;
