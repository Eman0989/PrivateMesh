"""Real Redis integration proof for cross-process event coordination."""

import json
import os
import select
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import pytest
from redis import Redis

PROJECT_ROOT = Path(__file__).resolve().parents[3]

REDIS_TEST_URL_ENV = "PRIVATEMESH_TEST_REDIS_URL"


def _child_environment(
    *,
    database_path: Path,
    redis_url: str | None,
    experiment_id: str,
) -> dict[str, str]:
    """Build an isolated environment for one fresh PrivateMesh process."""

    environment = os.environ.copy()

    environment["PRIVATEMESH_DATABASE_PATH"] = str(database_path)

    environment["PRIVATEMESH_20D_EXPERIMENT_ID"] = experiment_id

    if redis_url is None:
        environment.pop(
            "PRIVATEMESH_REDIS_URL",
            None,
        )
    else:
        environment["PRIVATEMESH_REDIS_URL"] = redis_url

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

    return environment


def test_real_redis_wakes_fresh_process_from_durable_sqlite(
    tmp_path: Path,
) -> None:
    """Redis should wake another process while SQLite remains authoritative."""

    redis_url = os.getenv(REDIS_TEST_URL_ENV)

    if not redis_url:
        pytest.skip(f"{REDIS_TEST_URL_ENV} is not configured")

    probe = Redis.from_url(
        redis_url,
        decode_responses=True,
    )

    assert probe.ping() is True

    initial_key_count = probe.dbsize()

    database_path = tmp_path / "privatemesh.db"

    experiment_id = str(uuid4())

    redis_environment = _child_environment(
        database_path=database_path,
        redis_url=redis_url,
        experiment_id=experiment_id,
    )

    subscriber_source = r"""
import asyncio
import json
import os
from uuid import UUID

from privatemesh_api.coordination.dependencies import (
    get_runtime_event_coordinator,
    runtime_event_coordinator,
)
from privatemesh_api.coordination.redis_events import (
    RedisRuntimeEventCoordinator,
)
from privatemesh_api.events.dependencies import (
    event_repository,
    event_service,
)
from privatemesh_api.events.models import (
    ExperimentEventType,
)

experiment_id = UUID(
    os.environ[
        "PRIVATEMESH_20D_EXPERIMENT_ID"
    ]
)

assert isinstance(
    runtime_event_coordinator,
    RedisRuntimeEventCoordinator,
)

assert (
    get_runtime_event_coordinator()
    is runtime_event_coordinator
)

assert (
    event_service._coordinator
    is runtime_event_coordinator
)


async def main() -> None:
    async with runtime_event_coordinator.subscribe(
        experiment_id
    ) as listener:
        print(
            "READY",
            flush=True,
        )

        notification = await listener.wait(
            wait_seconds=5.0
        )

        assert notification is not None
        assert (
            notification.experiment_id
            == experiment_id
        )
        assert notification.sequence == 1

        events = (
            event_repository.list_for_experiment(
                experiment_id,
                after_sequence=0,
            )
        )

        assert len(events) == 1

        event = events[0]

        assert event.sequence == 1
        assert (
            event.type
            == ExperimentEventType.EXPERIMENT_CREATED
        )
        assert event.data == {
            "proof": "redis-integration",
        }

        print(
            json.dumps(
                {
                    "notification_sequence": (
                        notification.sequence
                    ),
                    "sqlite_sequence": (
                        event.sequence
                    ),
                    "event_type": (
                        event.type.value
                    ),
                }
            ),
            flush=True,
        )


asyncio.run(main())
"""

    publisher_source = r"""
import json
import os
from uuid import UUID

from privatemesh_api.coordination.dependencies import (
    runtime_event_coordinator,
)
from privatemesh_api.coordination.redis_events import (
    RedisRuntimeEventCoordinator,
)
from privatemesh_api.events.dependencies import (
    event_repository,
    event_service,
)
from privatemesh_api.events.models import (
    ExperimentEventType,
)

experiment_id = UUID(
    os.environ[
        "PRIVATEMESH_20D_EXPERIMENT_ID"
    ]
)

assert isinstance(
    runtime_event_coordinator,
    RedisRuntimeEventCoordinator,
)

event = event_service.publish(
    experiment_id,
    ExperimentEventType.EXPERIMENT_CREATED,
    {
        "proof": "redis-integration",
    },
)

persisted = (
    event_repository.list_for_experiment(
        experiment_id
    )
)

assert persisted == [
    event
]

print(
    json.dumps(
        {
            "sequence": event.sequence,
            "event_type": event.type.value,
        }
    )
)
"""

    subscriber = subprocess.Popen(
        [
            sys.executable,
            "-c",
            subscriber_source,
        ],
        cwd=PROJECT_ROOT,
        env=redis_environment,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
    )

    assert subscriber.stdout is not None
    assert subscriber.stderr is not None

    readable, _, _ = select.select(
        [
            subscriber.stdout,
        ],
        [],
        [],
        5.0,
    )

    if not readable:
        subscriber.kill()

        _, stderr = subscriber.communicate()

        pytest.fail(f"Subscriber did not confirm Redis readiness.\n{stderr}")

    ready_line = subscriber.stdout.readline().strip()

    if ready_line != "READY":
        subscriber.kill()

        remaining_stdout, stderr = subscriber.communicate()

        pytest.fail(
            "Unexpected subscriber "
            f"readiness output: {ready_line!r}\n"
            f"stdout={remaining_stdout}\n"
            f"stderr={stderr}"
        )

    publisher = subprocess.run(
        [
            sys.executable,
            "-c",
            publisher_source,
        ],
        cwd=PROJECT_ROOT,
        env=redis_environment,
        capture_output=True,
        text=True,
        check=False,
        timeout=5.0,
    )

    if publisher.returncode != 0:
        subscriber.kill()
        subscriber.communicate()

        pytest.fail(
            f"Publisher process failed.\nstdout={publisher.stdout}\nstderr={publisher.stderr}"
        )

    publisher_result = json.loads(publisher.stdout.strip())

    assert publisher_result == {
        "sequence": 1,
        "event_type": "experiment_created",
    }

    try:
        (
            remaining_stdout,
            subscriber_stderr,
        ) = subscriber.communicate(timeout=5.0)
    except subprocess.TimeoutExpired:
        subscriber.kill()

        (
            remaining_stdout,
            subscriber_stderr,
        ) = subscriber.communicate()

        pytest.fail(
            "Subscriber did not wake "
            "within five seconds.\n"
            f"stdout={remaining_stdout}\n"
            f"stderr={subscriber_stderr}"
        )

    assert subscriber.returncode == 0, subscriber_stderr

    subscriber_result = json.loads(remaining_stdout.strip())

    assert subscriber_result == {
        "notification_sequence": 1,
        "sqlite_sequence": 1,
        "event_type": "experiment_created",
    }

    assert probe.dbsize() == initial_key_count

    probe.close()

    sqlite_only_environment = _child_environment(
        database_path=database_path,
        redis_url=None,
        experiment_id=experiment_id,
    )

    recovery_source = r"""
import os
from uuid import UUID

from privatemesh_api.coordination.dependencies import (
    runtime_event_coordinator,
)
from privatemesh_api.coordination.events import (
    InMemoryRuntimeEventCoordinator,
)
from privatemesh_api.events.dependencies import (
    event_repository,
)
from privatemesh_api.events.models import (
    ExperimentEventType,
)

experiment_id = UUID(
    os.environ[
        "PRIVATEMESH_20D_EXPERIMENT_ID"
    ]
)

assert isinstance(
    runtime_event_coordinator,
    InMemoryRuntimeEventCoordinator,
)

events = (
    event_repository.list_for_experiment(
        experiment_id
    )
)

assert len(events) == 1

event = events[0]

assert event.sequence == 1
assert (
    event.type
    == ExperimentEventType.EXPERIMENT_CREATED
)
assert event.data == {
    "proof": "redis-integration",
}

print("sqlite-recovered")
"""

    recovery = subprocess.run(
        [
            sys.executable,
            "-c",
            recovery_source,
        ],
        cwd=PROJECT_ROOT,
        env=sqlite_only_environment,
        capture_output=True,
        text=True,
        check=False,
        timeout=5.0,
    )

    assert recovery.returncode == 0, recovery.stderr

    assert recovery.stdout.strip() == "sqlite-recovered"
