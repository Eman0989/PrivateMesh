"""Runtime coordination for durable experiment events."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import (
    AbstractAsyncContextManager,
    asynccontextmanager,
)
from dataclasses import dataclass
from threading import Lock
from typing import Protocol
from uuid import UUID


@dataclass(
    frozen=True,
    slots=True,
)
class EventNotification:
    """Minimal notification that durable experiment events changed."""

    experiment_id: UUID
    sequence: int


class EventNotificationListener(Protocol):
    """Wait for runtime notifications for one experiment."""

    async def wait(
        self,
        *,
        wait_seconds: float | None = None,
    ) -> EventNotification | None:
        """Wait for the next notification or return None after the wait limit."""
        ...


class RuntimeEventCoordinator(Protocol):
    """Coordinate event wake-ups without owning durable event state."""

    def notify(
        self,
        notification: EventNotification,
    ) -> None:
        """Notify active listeners that durable state changed."""
        ...

    def subscribe(
        self,
        experiment_id: UUID,
    ) -> AbstractAsyncContextManager[EventNotificationListener]:
        """Create a listener scoped to one experiment."""
        ...


class _InMemoryEventNotificationListener:
    """One local asynchronous experiment-event listener."""

    def __init__(self) -> None:
        self._loop = asyncio.get_running_loop()
        self._queue: asyncio.Queue[EventNotification] = asyncio.Queue(
            maxsize=1,
        )

    async def wait(
        self,
        *,
        wait_seconds: float | None = None,
    ) -> EventNotification | None:
        """Wait for a notification, optionally with a bounded wait."""

        if wait_seconds is None:
            return await self._queue.get()

        try:
            async with asyncio.timeout(wait_seconds):
                return await self._queue.get()
        except TimeoutError:
            return None

    def deliver(
        self,
        notification: EventNotification,
    ) -> None:
        """Schedule delivery safely onto the subscriber event loop."""

        try:
            self._loop.call_soon_threadsafe(
                self._offer,
                notification,
            )
        except RuntimeError:
            # A listener whose event loop has already closed is stale.
            # Durable SQLite state remains authoritative.
            return

    def _offer(
        self,
        notification: EventNotification,
    ) -> None:
        """Keep only the newest wake-up when a listener falls behind."""

        if self._queue.full():
            self._queue.get_nowait()

        self._queue.put_nowait(
            notification,
        )


class InMemoryRuntimeEventCoordinator:
    """Coordinate event wake-ups within one API process."""

    def __init__(self) -> None:
        self._subscribers: dict[
            UUID,
            list[_InMemoryEventNotificationListener],
        ] = {}
        self._lock = Lock()

    def notify(
        self,
        notification: EventNotification,
    ) -> None:
        """Wake every local listener for the notification experiment."""

        with self._lock:
            listeners = tuple(
                self._subscribers.get(
                    notification.experiment_id,
                    (),
                )
            )

        for listener in listeners:
            listener.deliver(
                notification,
            )

    @asynccontextmanager
    async def subscribe(
        self,
        experiment_id: UUID,
    ) -> AsyncIterator[EventNotificationListener]:
        """Register one listener for the lifetime of the context."""

        listener = _InMemoryEventNotificationListener()

        with self._lock:
            self._subscribers.setdefault(
                experiment_id,
                [],
            ).append(
                listener,
            )

        try:
            yield listener
        finally:
            with self._lock:
                listeners = self._subscribers.get(
                    experiment_id,
                )

                if listeners is not None:
                    if listener in listeners:
                        listeners.remove(
                            listener,
                        )

                    if not listeners:
                        self._subscribers.pop(
                            experiment_id,
                            None,
                        )
