"""Tests for runtime coordination dependency selection."""

import os
import subprocess
import sys
from pathlib import Path

from privatemesh_api.coordination.dependencies import (
    build_runtime_event_coordinator,
    get_runtime_event_coordinator,
    runtime_event_coordinator,
)
from privatemesh_api.coordination.events import (
    InMemoryRuntimeEventCoordinator,
)
from privatemesh_api.coordination.redis_events import (
    RedisRuntimeEventCoordinator,
)


def test_shared_runtime_coordinator_defaults_to_in_memory() -> None:
    """Redis should remain opt-in when no URL is configured."""

    assert isinstance(
        runtime_event_coordinator,
        InMemoryRuntimeEventCoordinator,
    )
    assert get_runtime_event_coordinator() is runtime_event_coordinator


def test_builder_uses_in_memory_without_redis_url() -> None:
    """Missing Redis configuration should preserve local coordination."""

    coordinator = build_runtime_event_coordinator(None)

    assert isinstance(
        coordinator,
        InMemoryRuntimeEventCoordinator,
    )


def test_builder_uses_redis_when_url_is_configured() -> None:
    """Configured Redis should select the cross-process coordinator."""

    coordinator = build_runtime_event_coordinator("redis://127.0.0.1:6379/0")

    assert isinstance(
        coordinator,
        RedisRuntimeEventCoordinator,
    )


def test_configured_redis_is_shared_across_event_dependencies(
    tmp_path,
) -> None:
    """Import-time wiring should share one Redis coordinator everywhere."""

    repository_root = Path(__file__).resolve().parents[3]

    environment = os.environ.copy()
    environment["PRIVATEMESH_REDIS_URL"] = "redis://127.0.0.1:6379/9"
    environment["PRIVATEMESH_DATABASE_PATH"] = str(tmp_path / "privatemesh.db")

    code = """
from privatemesh_api.coordination.dependencies import (
    get_runtime_event_coordinator,
    runtime_event_coordinator,
)
from privatemesh_api.coordination.redis_events import (
    RedisRuntimeEventCoordinator,
)
from privatemesh_api.events.dependencies import event_service

coordinator = get_runtime_event_coordinator()

assert coordinator is runtime_event_coordinator
assert isinstance(
    coordinator,
    RedisRuntimeEventCoordinator,
)
assert event_service._coordinator is coordinator

print("redis-selected")
"""

    result = subprocess.run(
        [
            sys.executable,
            "-c",
            code,
        ],
        cwd=repository_root,
        env=environment,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == ("redis-selected")
