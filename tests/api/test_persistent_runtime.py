"""Integration proof for persistent runtime repository wiring."""

import json
import os
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def run_python(
    source: str,
    *,
    database_path: Path,
    extra_environment: dict[str, str] | None = None,
) -> subprocess.CompletedProcess[str]:
    """Run a fresh PrivateMesh Python process against one database."""

    environment = os.environ.copy()
    environment["PRIVATEMESH_DATABASE_PATH"] = str(database_path)

    api_path = str(PROJECT_ROOT / "apps/api")
    existing_python_path = environment.get("PYTHONPATH")

    environment["PYTHONPATH"] = (
        api_path
        if not existing_python_path
        else os.pathsep.join(
            [
                api_path,
                existing_python_path,
            ]
        )
    )

    if extra_environment is not None:
        environment.update(extra_environment)

    return subprocess.run(
        [
            sys.executable,
            "-c",
            source,
        ],
        cwd=PROJECT_ROOT,
        env=environment,
        text=True,
        capture_output=True,
        check=True,
    )


def test_runtime_state_survives_fresh_python_process(
    tmp_path: Path,
) -> None:
    """All runtime repositories should recover from the same database."""

    database_path = tmp_path / "privatemesh.db"

    first_process = run_python(
        """
import json
from uuid import uuid4

from privatemesh_api.clients.dependencies import client_repository
from privatemesh_api.clients.models import ClientRegister, FederatedClient
from privatemesh_api.events.dependencies import event_repository
from privatemesh_api.events.models import ExperimentEventType
from privatemesh_api.experiments.dependencies import experiment_repository
from privatemesh_api.experiments.models import Experiment, ExperimentCreate
from privatemesh_api.rounds.dependencies import round_repository
from privatemesh_api.rounds.models import (
    AggregatedModel,
    LocalModelUpdate,
    LocalModelUpdateCreate,
    TrainingRound,
)

assert type(experiment_repository).__name__ == "SQLiteExperimentRepository"
assert type(client_repository).__name__ == "SQLiteClientRepository"
assert type(round_repository).__name__ == "SQLiteRoundRepository"
assert type(event_repository).__name__ == "SQLiteEventRepository"

experiment = Experiment.from_create(
    ExperimentCreate(
        name="Runtime persistence proof",
    )
)
experiment_repository.create(
    experiment
)

client = FederatedClient.from_register(
    experiment.id,
    ClientRegister(
        client_key="restart-browser",
        display_name="Restart Browser",
        organization="PrivateMesh Lab",
        dataset_size=1000,
    ),
)
client_repository.create(
    client
)

training_round = TrainingRound.create(
    experiment.id,
    1,
    [
        client.id,
    ],
    model_dimension=3,
)
round_repository.create_round(
    training_round
)

update = LocalModelUpdate.from_create(
    experiment.id,
    training_round.id,
    client.id,
    LocalModelUpdateCreate(
        sample_count=1000,
        weights=[
            0.1,
            0.2,
            0.3,
        ],
        bias=0.05,
        training_loss=0.4,
        training_accuracy=0.8,
    ),
)
round_repository.create_update(
    update
)

aggregate = AggregatedModel(
    experiment_id=experiment.id,
    round_id=training_round.id,
    round_number=1,
    strategy="fedavg",
    total_sample_count=1000,
    contributor_count=1,
    weights=(
        0.1,
        0.2,
        0.3,
    ),
    bias=0.05,
    weighted_training_loss=0.4,
    weighted_training_accuracy=0.8,
)
round_repository.create_aggregate(
    aggregate
)

event = event_repository.append(
    experiment.id,
    ExperimentEventType.EXPERIMENT_CREATED,
    {
        "name": experiment.name,
    },
)

print(
    json.dumps(
        {
            "experiment_id": str(experiment.id),
            "client_id": str(client.id),
            "round_id": str(training_round.id),
            "event_sequence": event.sequence,
        }
    )
)
""",
        database_path=database_path,
    )

    identifiers = json.loads(first_process.stdout.strip())

    second_process = run_python(
        """
import json
import os
from uuid import UUID

from privatemesh_api.clients.dependencies import client_repository
from privatemesh_api.events.dependencies import event_repository
from privatemesh_api.events.models import ExperimentEventType
from privatemesh_api.experiments.dependencies import experiment_repository
from privatemesh_api.rounds.dependencies import round_repository

identifiers = json.loads(
    os.environ["PRIVATEMESH_TEST_IDENTIFIERS"]
)

experiment_id = UUID(
    identifiers["experiment_id"]
)
client_id = UUID(
    identifiers["client_id"]
)
round_id = UUID(
    identifiers["round_id"]
)

assert type(experiment_repository).__name__ == "SQLiteExperimentRepository"
assert type(client_repository).__name__ == "SQLiteClientRepository"
assert type(round_repository).__name__ == "SQLiteRoundRepository"
assert type(event_repository).__name__ == "SQLiteEventRepository"

experiment = experiment_repository.get(
    experiment_id
)
assert experiment is not None
assert experiment.name == "Runtime persistence proof"

client = client_repository.get(
    client_id
)
assert client is not None
assert client.experiment_id == experiment_id

training_round = round_repository.get_round(
    round_id
)
assert training_round is not None
assert training_round.experiment_id == experiment_id

update = round_repository.get_update(
    round_id,
    client_id,
)
assert update is not None
assert update.sample_count == 1000

aggregate = round_repository.get_aggregate(
    round_id
)
assert aggregate is not None
assert aggregate.weights == (
    0.1,
    0.2,
    0.3,
)

events = event_repository.list_for_experiment(
    experiment_id
)
assert [
    event.sequence
    for event in events
] == [
    1,
]

continued = event_repository.append(
    experiment_id,
    ExperimentEventType.EXPERIMENT_STARTED,
)
assert continued.sequence == 2

print("runtime persistence recovered")
""",
        database_path=database_path,
        extra_environment={
            "PRIVATEMESH_TEST_IDENTIFIERS": (json.dumps(identifiers)),
        },
    )

    assert second_process.stdout.strip() == "runtime persistence recovered"
