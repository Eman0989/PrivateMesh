"""Dependency providers for runtime event coordination."""

from privatemesh_api.coordination.config import get_redis_url
from privatemesh_api.coordination.events import (
    InMemoryRuntimeEventCoordinator,
    RuntimeEventCoordinator,
)
from privatemesh_api.coordination.redis_events import (
    RedisRuntimeEventCoordinator,
)


def build_runtime_event_coordinator(
    redis_url: str | None,
) -> RuntimeEventCoordinator:
    """Build the configured runtime wake-up coordinator."""

    if redis_url is None:
        return InMemoryRuntimeEventCoordinator()

    return RedisRuntimeEventCoordinator.from_url(redis_url)


runtime_event_coordinator = build_runtime_event_coordinator(get_redis_url())


def get_runtime_event_coordinator() -> RuntimeEventCoordinator:
    """Return the shared runtime event coordinator."""

    return runtime_event_coordinator
