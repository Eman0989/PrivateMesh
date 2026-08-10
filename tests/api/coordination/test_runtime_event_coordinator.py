"""Tests for local runtime event coordination."""

import asyncio
from uuid import uuid4

from privatemesh_api.coordination.events import (
    EventNotification,
    InMemoryRuntimeEventCoordinator,
)


def test_notification_without_subscribers_is_safe() -> None:
    """Publishing without active listeners should be a no-op."""

    coordinator = InMemoryRuntimeEventCoordinator()

    coordinator.notify(
        EventNotification(
            experiment_id=uuid4(),
            sequence=1,
        )
    )


def test_subscriber_receives_matching_notification() -> None:
    """A subscriber should receive its experiment notification."""

    async def scenario() -> None:
        coordinator = InMemoryRuntimeEventCoordinator()
        experiment_id = uuid4()

        notification = EventNotification(
            experiment_id=experiment_id,
            sequence=3,
        )

        async with coordinator.subscribe(experiment_id) as listener:
            coordinator.notify(
                notification,
            )

            received = await listener.wait(
                wait_seconds=0.1,
            )

        assert received == notification

    asyncio.run(scenario())


def test_notifications_are_scoped_by_experiment() -> None:
    """One experiment should not wake another experiment listener."""

    async def scenario() -> None:
        coordinator = InMemoryRuntimeEventCoordinator()

        first_experiment = uuid4()
        second_experiment = uuid4()

        async with coordinator.subscribe(first_experiment) as first_listener:
            async with coordinator.subscribe(second_experiment) as second_listener:
                notification = EventNotification(
                    experiment_id=first_experiment,
                    sequence=1,
                )

                coordinator.notify(
                    notification,
                )

                first_received = await first_listener.wait(
                    wait_seconds=0.1,
                )

                second_received = await second_listener.wait(
                    wait_seconds=0.01,
                )

        assert first_received == notification
        assert second_received is None

    asyncio.run(scenario())


def test_multiple_subscribers_receive_same_notification() -> None:
    """All listeners for one experiment should be awakened."""

    async def scenario() -> None:
        coordinator = InMemoryRuntimeEventCoordinator()
        experiment_id = uuid4()

        notification = EventNotification(
            experiment_id=experiment_id,
            sequence=4,
        )

        async with coordinator.subscribe(experiment_id) as first_listener:
            async with coordinator.subscribe(experiment_id) as second_listener:
                coordinator.notify(
                    notification,
                )

                first_received = await first_listener.wait(
                    wait_seconds=0.1,
                )
                second_received = await second_listener.wait(
                    wait_seconds=0.1,
                )

        assert first_received == notification
        assert second_received == notification

    asyncio.run(scenario())


def test_listener_timeout_returns_none() -> None:
    """Idle listeners should support bounded waits."""

    async def scenario() -> None:
        coordinator = InMemoryRuntimeEventCoordinator()
        experiment_id = uuid4()

        async with coordinator.subscribe(experiment_id) as listener:
            received = await listener.wait(
                wait_seconds=0.01,
            )

        assert received is None

    asyncio.run(scenario())


def test_sync_notification_can_wake_async_listener_from_thread() -> None:
    """Synchronous service code may notify an async SSE listener."""

    async def scenario() -> None:
        coordinator = InMemoryRuntimeEventCoordinator()
        experiment_id = uuid4()

        notification = EventNotification(
            experiment_id=experiment_id,
            sequence=7,
        )

        async with coordinator.subscribe(experiment_id) as listener:
            await asyncio.to_thread(
                coordinator.notify,
                notification,
            )

            received = await listener.wait(
                wait_seconds=0.1,
            )

        assert received == notification

    asyncio.run(scenario())


def test_slow_listener_keeps_latest_notification() -> None:
    """Wake-up delivery should coalesce to the newest sequence."""

    async def scenario() -> None:
        coordinator = InMemoryRuntimeEventCoordinator()
        experiment_id = uuid4()

        async with coordinator.subscribe(experiment_id) as listener:
            coordinator.notify(
                EventNotification(
                    experiment_id=experiment_id,
                    sequence=1,
                )
            )
            coordinator.notify(
                EventNotification(
                    experiment_id=experiment_id,
                    sequence=2,
                )
            )

            await asyncio.sleep(0)

            received = await listener.wait(
                wait_seconds=0.1,
            )

        assert received is not None
        assert received.experiment_id == experiment_id
        assert received.sequence == 2

    asyncio.run(scenario())
