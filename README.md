<div align="center">

# 🕸️ PrivateMesh

### Browser-Native Federated Learning Security & Privacy Laboratory

**Train locally. Attack deliberately. Defend robustly. Observe everything.**

<img
  src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=22&duration=2800&pause=900&color=2EE59D&center=true&vCenter=true&width=820&lines=Train+models+without+centralising+raw+data;Simulate+malicious+federated+clients;Compare+robust+aggregation+defences;Explore+differential+privacy+and+secure+aggregation;Replay+and+investigate+federated+runs"
  alt="Animated PrivateMesh capability banner"
/>

<br />

![Version](https://img.shields.io/badge/version-v1.0.0-18181b?style=for-the-badge)
![Python](https://img.shields.io/badge/Python-FastAPI-18181b?style=for-the-badge&logo=python)
![React](https://img.shields.io/badge/React-TypeScript-18181b?style=for-the-badge&logo=react)
![SQLite](https://img.shields.io/badge/SQLite-persistence-18181b?style=for-the-badge&logo=sqlite)
![Redis](https://img.shields.io/badge/Redis-runtime%20coordination-18181b?style=for-the-badge&logo=redis)
![Docker](https://img.shields.io/badge/Docker-local%20stack-18181b?style=for-the-badge&logo=docker)

</div>

<p align="center">
  <img
    src="docs/assets/privatemesh-defense-benchmark.png"
    alt="PrivateMesh defense benchmark comparing federated aggregation strategies under a model-poisoning attack"
    width="100%"
  />
</p>

<p align="center">
  <em>Defense benchmark — one poisoned client, three aggregation strategies, 99.97% reduction in poisoned-model drift, and 0 B raw data sent.</em>
</p>

---

## 🌐 Project Overview

PrivateMesh is an open-source browser-native laboratory for experimenting with
the **security, robustness, and privacy properties of federated machine
learning**.

Instead of collecting every institution's dataset in one central location,
PrivateMesh simulates multiple independent browser participants that train
locally and contribute model updates to a shared federation.

The platform then makes that federation observable and adversarial.

You can:

- train a shared model across distributed browser clients
- keep raw participant datasets local to the browser
- introduce malicious model-poisoning clients
- compare ordinary and robust aggregation strategies
- apply client-side differential privacy
- simulate secure-aggregation masking
- observe federation rounds in real time
- persist experiment history
- replay completed and failed experiments
- compare different experiment runs
- preserve partial results when an experiment fails

The core execution path is:

```text
Local Browser Dataset
        ↓
Local Model Training
        ↓
Optional Differential Privacy
        ↓
Optional Attack Simulation
        ↓
Optional Secure-Aggregation Mask
        ↓
Model Update Submission
        ↓
Server Aggregation
        ↓
Persistent Experiment State
        ↓
Live Monitoring / Results / Replay
```

PrivateMesh is designed for:

- federated-learning security research
- privacy-preserving ML demonstrations
- adversarial ML experiments
- robust aggregation comparisons
- distributed-systems portfolios
- machine-learning security presentations
- software-engineering interviews
- educational experimentation

> **Important:** PrivateMesh is a research and educational laboratory.
> Its differential-privacy diagnostics and secure-aggregation implementation
> demonstrate important mechanisms, but they are not substitutes for a
> production privacy accountant or production cryptographic
> secure-aggregation protocol.

---

## 🚀 Core Features

| Feature | Description |
| --- | --- |
| 🧠 **Browser-Side Training** | Trains participant models directly against local browser datasets |
| 🏦 **Federated Participants** | Simulates independent institutions participating in shared training |
| 🔒 **Local Raw Data** | Raw transaction records remain inside each browser participant |
| ⚔️ **Model-Poisoning Attacks** | Allows selected participants to manipulate updates before submission |
| 📊 **FedAvg** | Provides ordinary sample-weighted federated averaging as a baseline |
| 🛡️ **Coordinate Median** | Demonstrates robust coordinate-wise aggregation against poisoned updates |
| 🧱 **Trimmed Mean** | Demonstrates outlier-resistant federated aggregation |
| 🔐 **Differential Privacy** | Clips local model deltas and applies Gaussian noise before submission |
| 🕶️ **Secure-Aggregation Simulation** | Applies pairwise additive masks in FedAvg weighted-contribution space |
| 📡 **Live SSE Monitoring** | Streams ordered experiment lifecycle events to the browser |
| 💾 **SQLite Persistence** | Stores durable experiment, round, update, aggregate, and event state |
| ⚡ **Redis Coordination** | Provides optional runtime notification and wake-up coordination |
| 🕘 **Experiment History** | Lists persisted experiments across sessions |
| 🔁 **Replay** | Reconstructs persisted experiment execution state |
| ⚖️ **Run Comparison** | Compares stored experiment outcomes |
| 🚨 **Failure Recovery** | Preserves completed work and partial state when a run fails |
| 🐳 **Docker Environment** | Runs the complete web, API, Redis, and persistent-storage stack |
| 🔒 **Container Hardening** | Reduces API privileges with non-root execution and a read-only root filesystem |
| 🧪 **Automated Testing** | Covers frontend, API, persistence, federation, privacy, attacks, and secure aggregation |
| 🔄 **Continuous Integration** | Validates frontend, backend, and federation integration paths |

---

## 🧩 System Architecture

```mermaid
flowchart LR
    USER[Researcher / Developer]

    UI[React + TypeScript Lab]

    subgraph BROWSER[Browser Participants]
        DATA[Local Datasets]
        TRAIN[Local Training]
        DP[Differential Privacy]
        ATTACK[Attack Simulation]
        MASK[Secure-Aggregation Masking]
    end

    API[FastAPI Coordination Service]
    DB[(SQLite)]
    REDIS[(Redis)]
    SSE[Server-Sent Events]

    USER --> UI

    UI --> DATA
    DATA --> TRAIN
    TRAIN --> DP
    DP --> ATTACK
    ATTACK --> MASK

    MASK -->|Model updates only| API

    API --> DB
    API --> REDIS

    REDIS -->|Runtime wake-up| API
    DB -->|Durable ordered events| API

    API --> SSE
    SSE --> UI
```

### Architectural boundaries

- The **browser** owns participant datasets and performs local training.
- The **FastAPI service** coordinates experiments, clients, rounds, updates,
  aggregation, and lifecycle events.
- **SQLite** is the durable source of federation state.
- **Redis** is an optional runtime coordination layer.
- **Server-Sent Events** provide live experiment monitoring.
- **Nginx** serves the production frontend and proxies relative `/api` traffic
  to FastAPI inside Docker.
- Raw participant transaction records are not part of the model-update
  submission pipeline.

---

## 🧠 Federated Training Workflow

### 1. Experiment creation

A researcher configures a federated experiment, including:

- number of rounds
- minimum clients
- local epochs
- learning rate
- aggregation strategy
- differential-privacy settings
- secure-aggregation settings

The API creates a durable experiment record.

### 2. Browser participant registration

Each simulated institution registers as a federation participant while keeping
its local fraud dataset inside the browser.

### 3. Round creation

The coordination service opens a training round and determines which clients
participate.

### 4. Previous global model

For round one, clients train from the initial model state.

For later rounds, clients retrieve the aggregate produced by the previous
completed round.

### 5. Local training

Every participating browser trains against its own local dataset.

```text
Global Model
     ↓
Local Browser Dataset
     ↓
Local Epochs
     ↓
Client Model Update
```

### 6. Optional differential privacy

When enabled, PrivateMesh:

1. computes the local model delta
2. clips that delta to the configured L2 norm
3. adds Gaussian noise
4. reconstructs the privatized update
5. records privacy diagnostics

### 7. Optional malicious behavior

A participant configured as malicious may alter its model update before it is
submitted.

This enables controlled model-poisoning experiments.

### 8. Optional secure-aggregation masking

When secure aggregation is enabled, a pairwise additive mask is applied to the
update before API submission.

### 9. Update submission

The browser sends the resulting model parameters and federation metadata to the
FastAPI service.

Raw transaction records remain local.

### 10. Aggregation

When the required updates have arrived, the federation aggregates them using
the configured strategy.

Supported laboratory strategies include:

| Strategy | Purpose |
| --- | --- |
| `fedavg` | Standard sample-weighted federated averaging |
| `coordinate_median` | Robust coordinate-wise median |
| `trimmed_mean` | Robust aggregation after removing extreme values |

### 11. Persistence and monitoring

Federation state is stored in SQLite and lifecycle events are exposed through
SSE.

```text
Browser Clients
      ↓
Model Updates
      ↓
FastAPI
      ↓
Aggregation
      ↓
SQLite durable state
      ↓
Ordered lifecycle events
      ↓
SSE
      ↓
Live Federation UI
```

---

## ⚔️ Attack & Defence Laboratory

PrivateMesh is designed to make federated-learning attacks visible rather than
treating the federation as a black box.

A malicious participant can manipulate its locally produced update before
submission.

The current benchmark demonstrates how a poisoned client can affect ordinary
FedAvg and how robust aggregation changes the resulting global-model drift.

Example conceptual flow:

```text
Honest Client ──────┐
Honest Client ──────┤
Honest Client ──────┼──→ Aggregator ───→ Global Model
Malicious Client ×20┘
```

PrivateMesh can then compare:

```text
FedAvg
Coordinate Median
Trimmed Mean
```

against the same attack scenario.

This allows the UI to expose not only whether training completed, but **how
much the attack changed the resulting global model**.

---

## 🛡️ Robust Aggregation

### FedAvg

FedAvg provides the ordinary baseline.

For each participant update:

```text
weight = client_sample_count / total_sample_count
```

The server combines model parameters proportionally to local dataset size.

FedAvg performs well when participants are trustworthy but can be vulnerable
to poisoned updates.

### Coordinate Median

Coordinate Median independently selects the median value for each model
parameter across participant updates.

This reduces the influence of extreme values introduced by one malicious
client.

### Trimmed Mean

Trimmed Mean removes extreme parameter values before averaging the remaining
values.

It provides another laboratory defence against poisoned client updates.

PrivateMesh makes the three strategies directly comparable within the same
attack scenario.

---

## 🔐 Differential Privacy

PrivateMesh implements a client-side educational Gaussian mechanism.

For each client update:

```text
Local model
    ↓
Compute model delta
    ↓
L2 clipping
    ↓
Gaussian noise
    ↓
Privatized update
```

The configured privacy parameters include:

- clipping norm
- noise multiplier
- delta

Diagnostics include:

- original update norm
- clipped update norm
- clipping scale
- noise standard deviation
- estimated epsilon

### Privacy-accounting boundary

The current epsilon calculation is an **educational single-release estimate**.

It is intentionally **not** presented as:

- a full multi-round privacy accountant
- a formal end-to-end differential-privacy proof
- a production privacy guarantee

That limitation is part of the design and should remain explicit when using
PrivateMesh for demonstrations or research.

---

## 🕶️ Secure-Aggregation Simulation

PrivateMesh includes an educational pairwise additive masking mechanism.

For every participant pair:

```text
Client A receives +mask
Client B receives -mask
```

Across all participating clients:

```text
Σ masks = 0
```

The masks operate in sample-weighted contribution space so ordinary
server-side FedAvg can cancel them after aggregation.

Conceptually:

```text
Client A update + mask A ──┐
Client B update + mask B ──┤
Client C update + mask C ──┼──→ FedAvg
Client D update + mask D ──┘

mask A + mask B + mask C + mask D = 0
```

The simulation uses browser cryptographic randomness when generating masks.

### Security boundary

This feature demonstrates secure-aggregation **masking and cancellation**.

It is not a production distributed cryptographic protocol.

A production implementation would additionally need:

- authenticated participants
- independently negotiated pairwise secrets
- protocol transcripts
- malicious-peer protections
- dropout recovery
- key lifecycle management

---

## 📡 Live Federation Monitoring

PrivateMesh exposes ordered experiment lifecycle events through
**Server-Sent Events (SSE)**.

The stream endpoint is:

```text
GET /api/v1/experiments/{experiment_id}/events
```

A client may resume after an already observed event sequence:

```text
?after=<sequence>
```

Conceptually:

```text
Persistent SQLite Events
          ↓
FastAPI Event Service
          ↓
Redis runtime notification
          ↓
SSE stream
          ↓
Browser Federation Visualization
```

SQLite remains the durable source of truth.

Redis provides transient runtime coordination rather than replacing persistent
event storage.

Terminal lifecycle events include:

```text
experiment_completed
experiment_failed
```

The SSE stream closes after a terminal experiment state.

---

## 💾 Persistence Model

PrivateMesh stores durable experiment state in SQLite.

The persistent layer covers the information required for:

- experiments
- clients
- training rounds
- submitted updates
- aggregated models
- ordered lifecycle events
- history
- replay
- comparison
- failure recovery

Native development defaults to:

```text
.privatemesh/privatemesh.db
```

Override it using:

```text
PRIVATEMESH_DATABASE_PATH
```

Example:

```bash
export PRIVATEMESH_DATABASE_PATH=/path/to/privatemesh.db
```

---

## ⚡ Runtime Coordination

Redis can be enabled using:

```text
PRIVATEMESH_REDIS_URL
```

Example:

```bash
export PRIVATEMESH_REDIS_URL=redis://127.0.0.1:6379/0
```

The runtime model is deliberately separated:

```text
SQLite
  └── durable state + event sequence

Redis
  └── ephemeral runtime notification

SSE
  └── browser delivery
```

A typical event path is:

```text
Mutation
   ↓
SQLite transaction
   ↓
Durable event sequence N
   ↓
Redis notification
   ↓
SSE listener wakes
   ↓
API rereads SQLite
   ↓
Event N delivered
```

This means Redis is not the canonical experiment history.

---

## 🚨 Failure Recovery

An experiment can enter a terminal failed state without losing all work that
was already completed.

PrivateMesh preserves durable partial state so a failed run can still be:

- listed in history
- inspected
- replayed
- compared
- investigated

Conceptually:

```text
Experiment
    ↓
Round 1 completed
    ↓
Round 2 partially executed
    ↓
Failure
    ↓
experiment_failed
    ↓
Persist partial durable state
    ↓
History / Replay / Investigation
```

Failure is therefore part of the experiment record rather than an invisible
frontend error.

---

## 🔁 Experiment History, Replay & Comparison

PrivateMesh treats experiments as durable objects rather than temporary UI
sessions.

### History

Persisted experiments can be retrieved after the original browser run has
ended.

### Replay

The replay workflow reconstructs experiment state from persistent records.

### Comparison

Stored experiments can be compared to investigate differences in:

- federation configuration
- attack behavior
- aggregation strategy
- privacy configuration
- experiment outcome

This turns PrivateMesh from a one-shot visualization into a small federated
ML investigation environment.

---

## 🛠️ Technology Stack

### Frontend

| Technology | Purpose |
| --- | --- |
| React | Browser laboratory interface |
| TypeScript | Static typing and safer federation code |
| Vite | Development server and production bundling |
| CSS | Application and visualization styling |
| Vitest | Frontend unit and federation tests |
| Fetch / browser APIs | Communication with the coordination service |
| Web Crypto API | Cryptographic randomness for masking simulation |

### Backend

| Technology | Purpose |
| --- | --- |
| Python 3.11+ | Coordination-service runtime |
| FastAPI | HTTP API and SSE endpoints |
| Pydantic | Request, response, and domain validation |
| Uvicorn | ASGI server |
| SQLite | Durable experiment persistence |
| Redis client | Optional runtime event coordination |
| Pytest | API and persistence testing |
| Ruff | Python linting and formatting |

### Infrastructure

| Technology | Purpose |
| --- | --- |
| Docker | Reproducible runtime containers |
| Docker Compose | Complete local stack orchestration |
| Redis | Runtime event notification |
| SQLite volume | Persistent experiment state |
| Nginx | Production frontend serving and `/api` proxy |
| Git | Version control |
| GitHub | Repository hosting and collaboration |
| GitHub Actions | Automated validation |

---

## 📁 Project Structure

```text
PrivateMesh/
├── apps/
│   ├── api/
│   │   └── privatemesh_api/
│   │       ├── clients/
│   │       ├── coordination/
│   │       ├── events/
│   │       ├── experiments/
│   │       ├── rounds/
│   │       └── storage/
│   │
│   └── web/
│       ├── src/
│       │   ├── api/
│       │   ├── attacks/
│       │   ├── components/
│       │   │   ├── experiments/
│       │   │   ├── federation/
│       │   │   ├── replay/
│       │   │   ├── results/
│       │   │   └── splash/
│       │   ├── federation/
│       │   ├── ml/
│       │   ├── privacy/
│       │   ├── replay/
│       │   ├── secureAggregation/
│       │   └── simulation/
│       └── vite.config.ts
│
├── docs/
│   ├── architecture/
│   ├── decisions/
│   ├── protocol/
│   └── research/
│
├── infra/
│   └── docker/
│       ├── api.Dockerfile
│       ├── web.Dockerfile
│       └── nginx.conf
│
├── tests/
│   └── api/
│
├── scripts/
├── .github/
├── compose.yaml
├── package.json
├── pyproject.toml
└── README.md
```

---

## ⚙️ Installation Guide

PrivateMesh supports two local-development paths:

1. **Docker Compose** — recommended for the complete stack
2. **Native development** — useful while actively developing frontend or API
   code

---

## 🐳 Quick Start with Docker

### Prerequisites

Install:

- Git
- Docker Desktop
- Docker Compose

### 1. Clone the repository

```bash
git clone https://github.com/Eman0989/PrivateMesh.git
cd PrivateMesh
```

### 2. Build and start the complete stack

```bash
docker compose up -d --build
```

This starts:

```text
Redis
  ↓
FastAPI
  ↓
Nginx + React
```

### 3. Check service health

```bash
docker compose ps
```

The expected services are:

```text
redis
api
web
```

### 4. Open PrivateMesh

```text
http://localhost:5173
```

Only the web service publishes a host port.

The browser uses relative `/api` requests, and Nginx proxies those requests to
the internal FastAPI container.

### 5. Stop the stack

```bash
docker compose down
```

The SQLite named volume remains intact.

### Delete persisted Docker experiment data

```bash
docker compose down -v
```

> `docker compose down -v` deletes the persistent PrivateMesh development
> volume and therefore removes stored experiment data.

---

## 💻 Native Development

### Prerequisites

Install:

- Python 3.11 or newer
- Node.js
- npm
- Git

### 1. Clone

```bash
git clone https://github.com/Eman0989/PrivateMesh.git
cd PrivateMesh
```

### 2. Create the Python environment

```bash
python3 -m venv .venv
source .venv/bin/activate
```

### 3. Install API dependencies

```bash
python -m pip install -e ".[dev]"
```

### 4. Install frontend dependencies

```bash
npm ci
```

### 5. Start FastAPI

```bash
npm run dev:api
```

The native API listens at:

```text
http://127.0.0.1:8000
```

Check it with:

```bash
curl http://127.0.0.1:8000/health
```

### 6. Start React

Open a second terminal:

```bash
npm run dev:web
```

Vite proxies relative `/api` requests to:

```text
http://127.0.0.1:8000
```

---

## 🔐 Environment Configuration

### SQLite database path

Environment variable:

```text
PRIVATEMESH_DATABASE_PATH
```

Native default:

```text
.privatemesh/privatemesh.db
```

Example:

```bash
export PRIVATEMESH_DATABASE_PATH="$HOME/privatemesh/privatemesh.db"
```

### Redis URL

Environment variable:

```text
PRIVATEMESH_REDIS_URL
```

Example:

```bash
export PRIVATEMESH_REDIS_URL=redis://127.0.0.1:6379/0
```

Redis is optional during native development.

When no Redis URL is configured, PrivateMesh can operate without the external
Redis runtime coordinator.

### Docker configuration

Docker Compose configures:

```text
PRIVATEMESH_DATABASE_PATH=/var/lib/privatemesh/privatemesh.db
PRIVATEMESH_REDIS_URL=redis://redis:6379/0
```

The database lives inside the persistent:

```text
privatemesh-data
```

named volume.

---

## ▶️ How to Use PrivateMesh

A typical laboratory workflow is:

1. Start PrivateMesh.
2. Open the dashboard.
3. Create a new experiment.
4. Choose the federation configuration.
5. Select an aggregation strategy.
6. Configure differential privacy if required.
7. Configure secure aggregation if required.
8. Launch the experiment.
9. Observe browser participants joining the federation.
10. Watch rounds progress through the live federation visualization.
11. Inspect malicious-client behavior when an attack is enabled.
12. Review the final results.
13. Compare robust aggregation against FedAvg.
14. Open experiment history.
15. Replay or compare persisted runs.

PrivateMesh intentionally exposes the federation lifecycle so the researcher
can see **where an attack enters the pipeline and where a defence changes the
result**.

---

## 🌐 API Overview

The coordination API is versioned under:

```text
/api/v1
```

Core resource groups include:

```text
experiments
clients
rounds
events
```

### Service health

```http
GET /health
```

Example response:

```json
{
  "status": "ok",
  "service": "privatemesh-api",
  "version": "1.0.0"
}
```

### Create an experiment

```http
POST /api/v1/experiments
```

### List experiments

```http
GET /api/v1/experiments
```

### Retrieve an experiment

```http
GET /api/v1/experiments/{experiment_id}
```

### Start an experiment

```http
POST /api/v1/experiments/{experiment_id}/start
```

### Fail an experiment

```http
POST /api/v1/experiments/{experiment_id}/fail
```

### Stream lifecycle events

```http
GET /api/v1/experiments/{experiment_id}/events
```

Resume after a known event:

```http
GET /api/v1/experiments/{experiment_id}/events?after=12
```

---

## 📊 Example Defence Benchmark

A typical PrivateMesh benchmark can model four institutions:

```text
Northstar Bank  ─ honest
Atlas Bank      ─ honest
Meridian Bank   ─ honest
Nova Bank       ─ malicious
```

A poisoning attack can then be evaluated against multiple aggregation
strategies.

Conceptually:

| Strategy | Attack Response |
| --- | --- |
| FedAvg | Poisoned update can propagate into the global model |
| Coordinate Median | Extreme malicious coordinates are strongly reduced |
| Trimmed Mean | Extreme update values can be excluded before averaging |

The dashboard visualizes global-model drift so the defence effect is
observable rather than hidden inside aggregate accuracy alone.

---

## 🧪 Testing & Validation

Run the complete repository check:

```bash
npm run check
```

This validates the main frontend and API paths.

### Frontend

```bash
npm run lint:web
npm run build:web
npm run test:web
```

### Backend

```bash
npm run lint:api
npm run format:api:check
npm run test:api
```

### Docker

Validate Compose:

```bash
docker compose config
```

Start the complete integration environment:

```bash
docker compose up -d --build
```

Inspect health:

```bash
docker compose ps
```

---

## 🔒 Docker Security Posture

PrivateMesh applies baseline runtime hardening to the Docker development
environment.

### FastAPI container

The API:

- runs as a dedicated `privatemesh` user
- uses UID/GID `10001`
- runs with a read-only root filesystem
- receives a writable `/tmp` tmpfs
- drops all Linux capabilities
- runs with `no-new-privileges`
- keeps only the persistent SQLite mount writable

### Redis container

Redis:

- remains on the image's built-in non-root runtime user
- runs with `no-new-privileges`
- does not publish a Redis port to the host

### Web container

Nginx:

- runs with `no-new-privileges`
- hides its version
- applies baseline browser security headers
- proxies `/api` internally to FastAPI

Configured headers include:

```text
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

These measures reduce unnecessary privileges, but the Docker environment is
still intended primarily for local development rather than as a complete
production deployment profile.

---

## 🧭 Security & Privacy Boundaries

PrivateMesh deliberately makes its guarantees explicit.

### Raw data locality

Raw participant transaction data remains local to the browser federation
participant during the training pipeline.

Model parameters and federation metadata are submitted to the coordination
service.

### Differential privacy

The current implementation demonstrates clipping and Gaussian perturbation.

Its epsilon diagnostic is educational and does not implement full multi-round
privacy accounting.

### Secure aggregation

Pairwise masking demonstrates the cancellation property required for secure
aggregation.

The current implementation does not provide a complete distributed
cryptographic secure-aggregation protocol.

### Browser simulation

Multiple participants are simulated inside the web application.

This provides a deterministic and inspectable laboratory environment, but it
is not equivalent to mutually distrustful clients running on separate
independent machines.

### Docker hardening

Container restrictions reduce unnecessary privileges but should not be treated
as a complete production security architecture.

---

## 🧭 Design Principles

PrivateMesh follows several deliberate engineering principles.

### Raw data stays local

Federated learning is useful only if the federation does not quietly recreate
a central dataset.

### Durable state beats transient UI state

Experiment history, failure information, and lifecycle events are persisted so
runs can be investigated later.

### Security mechanisms should be observable

Attacks, defences, privacy transformations, and masking should be visible in
the laboratory rather than hidden inside opaque backend logic.

### Failure is part of the experiment

A failed run should still leave useful evidence.

### Redis is coordination, not history

Transient runtime messaging is separated from persistent experiment state.

### Educational mechanisms must be labelled honestly

Simplified privacy accounting and secure-aggregation simulations are useful
only when their boundaries are explicit.

---

## 📈 Current Project State

PrivateMesh currently includes:

- browser-native federated training
- synthetic fraud-data federation scenarios
- logistic-regression training
- multi-client simulation
- model-poisoning attacks
- FedAvg aggregation
- Coordinate Median aggregation
- Trimmed Mean aggregation
- differential-privacy transformation
- secure-aggregation masking simulation
- live federation monitoring
- durable lifecycle events
- SSE event streaming
- SQLite persistence
- optional Redis coordination
- experiment history
- experiment replay
- experiment comparison
- failure recovery
- results dashboard
- Docker Compose environment
- Nginx reverse proxy
- runtime container hardening
- frontend and backend automated tests
- GitHub CI validation

---

## 🧱 Engineering Philosophy

PrivateMesh is not intended to hide the complexity of federated learning.

It is intended to make that complexity **inspectable**.

A researcher should be able to answer:

```text
What happened?
Why did it happen?
Which client caused it?
Which defence changed it?
What crossed the network boundary?
What stayed local?
What persisted?
What failed?
Can I replay it?
```

That is the purpose of the project.

---

## ⚠️ Research Disclaimer

PrivateMesh is an educational and experimental system.

It should not currently be used as:

- a production federated-learning service
- a formal differential-privacy implementation
- a production secure-aggregation protocol
- a banking or fraud-detection production system
- a substitute for independent cryptographic or security review

The attack, privacy, and aggregation mechanisms are intended to make
federated-learning behaviour easier to study.

---

## 🤝 Contributing

Contributions that improve the laboratory while preserving clear security
boundaries are welcome.

Before submitting changes:

```bash
npm run check
```

For infrastructure changes, also validate:

```bash
docker compose config
```

Changes to privacy, aggregation, secure aggregation, persistence, or federation
lifecycle behavior should include corresponding tests.

---

<div align="center">

## 🕸️ PrivateMesh

### Federated learning should not require blind trust.

**Train locally · Attack safely · Defend visibly · Investigate completely**

</div>