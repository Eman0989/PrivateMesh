"""Dependency providers for runtime event coordination."""

from privatemesh_api.coordination.events import (
    InMemoryRuntimeEventCoordinator,
    RuntimeEventCoordinator,
)

runtime_event_coordinator = InMemoryRuntimeEventCoordinator()


def get_runtime_event_coordinator() -> RuntimeEventCoordinator:
    """Return the shared runtime event coordinator."""

    return runtime_event_coordinator
