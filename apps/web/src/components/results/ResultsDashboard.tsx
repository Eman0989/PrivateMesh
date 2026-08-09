import { useState } from "react";

import { PrivateMeshClient } from "../../api/privateMeshClient";

import {
  runAttackDefenseComparison,
  type AttackDefenseComparisonResult,
} from "../../simulation/attackDefenseComparison";

import type {
  MultiClientSimulationOptions,
  MultiClientSimulationResult,
  SimulationAggregationStrategy,
} from "../../simulation/multiClientSimulation";

import "./ResultsDashboard.css";

interface ResultsDashboardProps {
  result: MultiClientSimulationResult;
  options: MultiClientSimulationOptions;
  onOverview: () => void;
  onNewExperiment: () => void;
}

interface MetricPoint {
  round: number;
  value: number;
}

interface MetricChartProps {
  label: string;
  points: MetricPoint[];
  formatValue: (value: number) => string;
}

function ShieldMark() {
  return (
    <div className="shield-mark" aria-hidden="true">
      <div className="shield-core" />
    </div>
  );
}

function strategyLabel(strategy: SimulationAggregationStrategy): string {
  switch (strategy) {
    case "coordinate_median":
      return "Coordinate Median";

    case "trimmed_mean":
      return "Trimmed Mean";

    default:
      return "FedAvg";
  }
}

function attackLabel(attackType: string | null): string {
  switch (attackType) {
    case "scale":
      return "Scale amplification";

    case "sign_flip":
      return "Sign flip";

    default:
      return attackType ?? "None";
  }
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

function MetricChart({ label, points, formatValue }: MetricChartProps) {
  if (points.length === 0) {
    return (
      <div className="results-chart-empty">
        No {label.toLowerCase()} metrics were returned.
      </div>
    );
  }

  const width = 640;
  const height = 220;

  const left = 48;
  const right = 20;
  const top = 24;
  const bottom = 38;

  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;

  const values = points.map(({ value }) => value);

  const minimum = Math.min(...values);
  const maximum = Math.max(...values);

  const rawRange = maximum - minimum;

  const fallbackRange = Math.abs(maximum) > 0 ? Math.abs(maximum) * 0.08 : 0.08;

  const range = rawRange || fallbackRange;

  const lower = rawRange === 0 ? minimum - range / 2 : minimum;
  const upper = rawRange === 0 ? maximum + range / 2 : maximum;

  const scaleX = (index: number): number => {
    if (points.length === 1) {
      return left + plotWidth / 2;
    }

    return left + (index / (points.length - 1)) * plotWidth;
  };

  const scaleY = (value: number): number =>
    top + ((upper - value) / (upper - lower)) * plotHeight;

  const polyline = points
    .map(({ value }, index) => `${scaleX(index)},${scaleY(value)}`)
    .join(" ");

  const latest = points[points.length - 1];

  return (
    <div className="results-chart">
      <div className="results-chart-heading">
        <div>
          <span>TRAINING CURVE</span>
          <h3>{label}</h3>
        </div>

        <strong>{formatValue(latest.value)}</strong>
      </div>

      <svg
        className="results-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${label} by federation round`}
      >
        <title>{label} by federation round</title>

        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = top + ratio * plotHeight;

          return (
            <line
              key={ratio}
              className="results-chart-grid-line"
              x1={left}
              x2={width - right}
              y1={y}
              y2={y}
            />
          );
        })}

        <text className="results-chart-axis-label" x={left} y={16}>
          {formatValue(upper)}
        </text>

        <text className="results-chart-axis-label" x={left} y={height - 8}>
          ROUND {points[0].round}
        </text>

        <text
          className="results-chart-axis-label results-chart-axis-end"
          x={width - right}
          y={height - 8}
        >
          ROUND {latest.round}
        </text>

        <polyline className="results-chart-line" points={polyline} />

        {points.map(({ round, value }, index) => (
          <circle
            key={round}
            className="results-chart-point"
            cx={scaleX(index)}
            cy={scaleY(value)}
            r="4"
          />
        ))}
      </svg>
    </div>
  );
}

export default function ResultsDashboard({
  result,
  options,
  onOverview,
  onNewExperiment,
}: ResultsDashboardProps) {
  const [comparison, setComparison] =
    useState<AttackDefenseComparisonResult | null>(null);

  const [comparisonState, setComparisonState] = useState<
    "idle" | "running" | "error"
  >("idle");

  const [comparisonError, setComparisonError] = useState("");

  const finalRound = result.rounds[result.rounds.length - 1] ?? null;

  const strategy =
    finalRound?.aggregationStrategy ?? options.aggregationStrategy ?? "fedavg";

  const maliciousClient =
    result.clients.find(({ role }) => role === "malicious") ?? null;

  const totalRecords = result.clients.reduce(
    (total, client) => total + client.datasetSize,
    0,
  );

  const accuracyPoints: MetricPoint[] = [];
  const lossPoints: MetricPoint[] = [];

  for (const round of result.rounds) {
    if (round.weightedTrainingAccuracy !== null) {
      accuracyPoints.push({
        round: round.roundNumber,
        value: round.weightedTrainingAccuracy,
      });
    }

    if (round.weightedTrainingLoss !== null) {
      lossPoints.push({
        round: round.roundNumber,
        value: round.weightedTrainingLoss,
      });
    }
  }

  const recordsPerClient =
    options.datasetSize ?? result.clients[0]?.datasetSize ?? 0;

  const runComparison = async (): Promise<void> => {
    if (!options.attack || comparisonState === "running") {
      return;
    }

    setComparisonState("running");
    setComparisonError("");

    try {
      const api = new PrivateMeshClient();

      const nextComparison = await runAttackDefenseComparison(api, {
        rounds: options.rounds,
        datasetSize: options.datasetSize,
        localEpochs: options.localEpochs,
        learningRate: options.learningRate,
        institutions: options.institutions,
        attack: options.attack,
        experimentNamePrefix: `${result.experiment.name} comparison`,
      });

      setComparison(nextComparison);
      setComparisonState("idle");
    } catch (error) {
      setComparisonState("error");

      setComparisonError(
        error instanceof Error
          ? error.message
          : "The comparison could not be completed.",
      );
    }
  };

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
            onClick={onNewExperiment}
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
              <span>Raw transactions remained inside each browser.</span>
            </div>
          </div>

          <div className="version">
            PrivateMesh
            <span>v0.1.0</span>
          </div>
        </div>
      </aside>

      <main className="dashboard results-dashboard">
        <header className="topbar results-topbar">
          <div>
            <span className="eyebrow">FEDERATION RESULTS</span>

            <h1>Results dashboard</h1>
          </div>

          <div className="results-topbar-actions">
            <button
              className="results-secondary-button"
              type="button"
              onClick={onOverview}
            >
              Overview
            </button>

            <button
              className="results-primary-button"
              type="button"
              onClick={onNewExperiment}
            >
              + New experiment
            </button>
          </div>
        </header>

        <section className="results-run-header">
          <div>
            <span className="results-kicker">COMPLETED EXPERIMENT</span>

            <h2>{result.experiment.name}</h2>

            <p>
              The global model completed {result.rounds.length} federation
              rounds using {strategyLabel(strategy)}.
            </p>
          </div>

          <div className="results-complete-pill">
            <span />
            COMPLETED
          </div>
        </section>

        <section className="results-stat-grid">
          <article className="results-stat-card">
            <span>FINAL ACCURACY</span>

            <strong>
              {formatPercent(finalRound?.weightedTrainingAccuracy ?? null)}
            </strong>

            <small>Weighted training accuracy</small>
          </article>

          <article className="results-stat-card">
            <span>FINAL LOSS</span>

            <strong>
              {formatLoss(finalRound?.weightedTrainingLoss ?? null)}
            </strong>

            <small>Weighted training loss</small>
          </article>

          <article className="results-stat-card">
            <span>ROUNDS COMPLETED</span>

            <strong>{result.rounds.length}</strong>

            <small>
              {result.rounds.length === 1
                ? "Federation round"
                : "Federation rounds"}
            </small>
          </article>

          <article className="results-stat-card">
            <span>LOCAL RECORDS</span>

            <strong>{totalRecords.toLocaleString()}</strong>

            <small>Across {result.clients.length} participants</small>
          </article>
        </section>

        <section className="results-chart-grid">
          <MetricChart
            label="Accuracy"
            points={accuracyPoints}
            formatValue={(value) => formatPercent(value)}
          />

          <MetricChart
            label="Loss"
            points={lossPoints}
            formatValue={(value) => formatLoss(value)}
          />
        </section>

        <section className="results-details-grid">
          <article className="results-panel">
            <div className="results-panel-heading">
              <div>
                <span>RUN CONFIGURATION</span>
                <h3>Experiment details</h3>
              </div>
            </div>

            <div className="results-detail-list">
              <div>
                <span>Aggregation</span>
                <strong>{strategyLabel(strategy)}</strong>
              </div>

              <div>
                <span>Participants</span>
                <strong>{result.clients.length}</strong>
              </div>

              <div>
                <span>Records / client</span>
                <strong>{recordsPerClient.toLocaleString()}</strong>
              </div>

              <div>
                <span>Local epochs</span>
                <strong>{options.localEpochs ?? 1}</strong>
              </div>

              <div>
                <span>Learning rate</span>
                <strong>{options.learningRate ?? 0.01}</strong>
              </div>

              <div>
                <span>Attack</span>
                <strong
                  className={
                    maliciousClient ? "results-danger-text" : undefined
                  }
                >
                  {maliciousClient
                    ? attackLabel(maliciousClient.attackType)
                    : "None"}
                </strong>
              </div>

              <div className="results-detail-wide">
                <span>Experiment ID</span>
                <code>{result.experiment.id}</code>
              </div>
            </div>
          </article>

          <article className="results-panel">
            <div className="results-panel-heading">
              <div>
                <span>FEDERATION MEMBERS</span>
                <h3>Participants</h3>
              </div>

              <strong>{result.clients.length}</strong>
            </div>

            <div className="results-participant-list">
              {result.clients.map((client) => (
                <div
                  className={[
                    "results-participant",
                    client.role === "malicious"
                      ? "results-participant-malicious"
                      : "",
                  ].join(" ")}
                  key={client.clientId}
                >
                  <div className="results-participant-monogram">
                    {client.organization.charAt(0)}
                  </div>

                  <div className="results-participant-copy">
                    <strong>{client.organization}</strong>

                    <span>
                      {client.datasetSize.toLocaleString()} local records ·{" "}
                      {formatPercent(client.fraudRate)} fraud
                    </span>
                  </div>

                  <div
                    className={[
                      "results-role-pill",
                      client.role === "malicious"
                        ? "results-role-malicious"
                        : "results-role-honest",
                    ].join(" ")}
                  >
                    {client.role === "malicious"
                      ? attackLabel(client.attackType)
                      : "Honest"}
                  </div>
                </div>
              ))}
            </div>
          </article>
        </section>

        <section className="results-round-panel">
          <div className="results-panel-heading">
            <div>
              <span>ROUND HISTORY</span>
              <h3>Federation metrics</h3>
            </div>

            <strong>{result.rounds.length} rounds</strong>
          </div>

          <div className="results-table-wrap">
            <table className="results-table">
              <thead>
                <tr>
                  <th>Round</th>
                  <th>Strategy</th>
                  <th>Contributors</th>
                  <th>Samples</th>
                  <th>Accuracy</th>
                  <th>Loss</th>
                </tr>
              </thead>

              <tbody>
                {result.rounds.map((round) => (
                  <tr key={round.roundId}>
                    <td>
                      <strong>
                        {String(round.roundNumber).padStart(2, "0")}
                      </strong>
                    </td>

                    <td>{strategyLabel(round.aggregationStrategy)}</td>

                    <td>
                      {round.contributorCount}
                      <span className="results-table-muted">
                        {" "}
                        / {round.participantCount}
                      </span>
                    </td>

                    <td>{round.totalSampleCount.toLocaleString()}</td>

                    <td className="results-table-positive">
                      {formatPercent(round.weightedTrainingAccuracy)}
                    </td>

                    <td>{formatLoss(round.weightedTrainingLoss)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="results-comparison-panel">
          <div className="results-comparison-heading">
            <div>
              <span>ATTACK / DEFENSE COMPARISON</span>
              <h3>Aggregation resilience</h3>

              <p>
                Compare each aggregation strategy against a clean baseline using
                the same federation configuration and attack profile.
              </p>
            </div>

            {options.attack ? (
              <button
                className="results-primary-button"
                type="button"
                onClick={() => void runComparison()}
                disabled={comparisonState === "running"}
              >
                {comparisonState === "running"
                  ? "Running comparison…"
                  : comparison
                    ? "Run again"
                    : "Run comparison"}
              </button>
            ) : null}
          </div>

          {!options.attack ? (
            <div className="results-comparison-empty">
              This experiment did not include a poisoning attack. Start an
              attacked experiment to measure defense resilience.
            </div>
          ) : comparisonState === "error" ? (
            <div className="results-comparison-error">{comparisonError}</div>
          ) : comparison ? (
            <div className="results-comparison-table-wrap">
              <table className="results-table results-comparison-table">
                <thead>
                  <tr>
                    <th>Strategy</th>
                    <th>Clean accuracy</th>
                    <th>Attacked accuracy</th>
                    <th>Clean loss</th>
                    <th>Attacked loss</th>
                    <th>L2 drift</th>
                    <th>Drift reduction</th>
                  </tr>
                </thead>

                <tbody>
                  {comparison.strategies.map((strategy) => (
                    <tr key={strategy.strategy}>
                      <td>
                        <strong>{strategyLabel(strategy.strategy)}</strong>
                      </td>

                      <td>
                        {formatPercent(
                          strategy.cleanFinalRound.weightedTrainingAccuracy,
                        )}
                      </td>

                      <td>
                        {formatPercent(
                          strategy.attackedFinalRound.weightedTrainingAccuracy,
                        )}
                      </td>

                      <td>
                        {formatLoss(
                          strategy.cleanFinalRound.weightedTrainingLoss,
                        )}
                      </td>

                      <td>
                        {formatLoss(
                          strategy.attackedFinalRound.weightedTrainingLoss,
                        )}
                      </td>

                      <td>
                        {strategy.parameterDivergence.l2Distance.toFixed(4)}
                      </td>

                      <td
                        className={
                          strategy.strategy === "fedavg"
                            ? undefined
                            : "results-table-positive"
                        }
                      >
                        {strategy.driftReductionVsFedAvgPercent === null
                          ? "—"
                          : strategy.strategy === "fedavg"
                            ? "Baseline"
                            : `${strategy.driftReductionVsFedAvgPercent.toFixed(
                                1,
                              )}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="results-comparison-empty">
              Run the comparison to execute clean and attacked federations
              across FedAvg, Coordinate Median, and Trimmed Mean.
            </div>
          )}
        </section>

        <section className="results-privacy-note">
          <div className="results-privacy-icon">✓</div>

          <div>
            <strong>Federation boundary preserved</strong>

            <span>
              Results were produced from model updates and aggregate metrics.
              Raw participant datasets were never centralised.
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
