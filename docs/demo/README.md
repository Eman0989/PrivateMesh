# PrivateMesh Demo Scenarios

PrivateMesh provides four deterministic presets for demonstrating the main security and privacy behaviors of the federated-learning laboratory.

The presets are defined in `apps/web/src/simulation/demoScenarios.ts` and reuse the existing simulation and comparison engines. They do not introduce a separate demo execution path.

## Scenario Matrix

| Scenario | Aggregation | Attack | Differential Privacy | Secure Aggregation |
| --- | --- | --- | --- | --- |
| Clean Federation | FedAvg | None | Off | Off |
| Poisoning Attack | FedAvg | Nova ×20 scale | Off | Off |
| Robust Defence Benchmark | FedAvg, Coordinate Median, Trimmed Mean | Nova ×20 scale | Off | Off |
| Privacy-Preserving Federation | FedAvg | None | On | On |

All presets use Northstar Bank, Atlas Bank, Meridian Bank, and Nova Bank.

## 1. Clean Federation

An honest four-bank baseline:

```text
Rounds: 3
Dataset size per institution: 256
Local epochs: 1
Learning rate: 0.01
Aggregation: FedAvg
```

Use this scenario to show the normal lifecycle from browser-local training through update submission, aggregation, persistence, and results.

## 2. Poisoning Attack

Nova Bank becomes the malicious participant and scales its locally trained model update by ×20 before FedAvg aggregation.

```text
Northstar ─ honest ─────┐
Atlas     ─ honest ─────┤
Meridian  ─ honest ─────┼──→ FedAvg
Nova      ─ malicious ×20┘
```

The scenario demonstrates how ordinary federated averaging can be influenced by one poisoned contribution.

## 3. Robust Defence Benchmark

This preset reuses `runAttackDefenseComparison()` to execute clean and attacked runs across:

```text
FedAvg
Coordinate Median
Trimmed Mean
```

Configuration:

```text
Rounds: 2
Dataset size per institution: 64
Local epochs: 1
Learning rate: 0.01
Attacker: Nova Bank
Attack: scale ×20
```

The comparison reports L2 parameter divergence, mean absolute parameter delta, maximum absolute parameter delta, and drift reduction relative to FedAvg.

## 4. Privacy-Preserving Federation

This preset combines the approved differential-privacy defaults with the educational secure-aggregation simulation:

```text
Aggregation: FedAvg

Differential privacy:
  clipping norm: 1
  noise multiplier: 0.8
  delta: 1e-5

Secure aggregation:
  mask scale: 1
```

Execution order:

```text
Local dataset
    ↓
Local training
    ↓
Differential privacy
    ↓
Pairwise masking
    ↓
Model update submission
    ↓
FedAvg
```

Secure aggregation remains restricted to FedAvg.

## Programmatic Usage

Retrieve a preset:

```ts
import { getDemoScenario } from "./simulation/demoScenarios";

const scenario = getDemoScenario("poisoning_attack");
```

Run a preset with an existing `PrivateMeshClient`:

```ts
import { runDemoScenario } from "./simulation/demoScenarios";

const execution = await runDemoScenario(
  api,
  "robust_defense_benchmark",
);
```

Simulation presets dispatch to `runMultiClientSimulation()`. The defence benchmark dispatches to `runAttackDefenseComparison()`.

## Recommended Presentation Order

```text
1. Clean Federation
2. Poisoning Attack
3. Robust Defence Benchmark
4. Privacy-Preserving Federation
```

This moves from baseline behavior to attack impact, defence, and finally privacy mechanisms.

## Research Boundaries

The presets do not change the guarantees of the underlying laboratory mechanisms. Differential-privacy epsilon remains an educational single-release estimate. Secure aggregation remains an educational browser-side pairwise-masking simulation. Browser participants are simulated institutions rather than mutually distrustful remote machines.

Raw participant datasets remain in the browser-side training path. SQLite remains the durable experiment source of truth, while Redis remains optional runtime coordination.

## Validation

Focused preset tests:

```bash
npm run test --workspace=apps/web -- src/simulation/demoScenarios.test.ts
```

Full repository gate:

```bash
npm run check
```
