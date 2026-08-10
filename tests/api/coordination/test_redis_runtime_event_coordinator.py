"""Tests for Redis-backed runtime event coordination."""

import asyncio
import json
from collections.abc import Mapping
from uuid import uuid4

from privatemesh_api.coordination.config import (
    REDIS_URL_ENV,
    get_redis_url,
)
from privatemesh_api.coordination.events import (
    EventNotification,
)
from privatemesh_api.coordination.redis_events import (
    RedisRuntimeEventCoordinator,
    event_notification_channel,
)


class FakePublisher:
    """Capture Redis publish calls without a Redis server."""

    def __init__(self) -> None:
        self.published: list[tuple[str, str]] = []

    def publish(
        self,
        channel: str,
        message: str,
    ) -> int:
        self.published.append(
            (
                channel,
                message,
            )
        )
        return 1


class FakePubSub:
    """Small deterministic async Pub/Sub fake."""

    def __init__(self) -> None:
        self.messages: list[Mapping[str, object] | None] = []
        self.subscribed: list[str] = []
        self.unsubscribed: list[str] = []
        self.closed = False
        self.get_message_calls: list[dict[str, object]] = []

    async def subscribe(
        self,
        *channels: str,
    ) -> None:
        self.subscribed.extend(channels)

        for channel in channels:
            self.messages.append(
                {
                    "type": "subscribe",
                    "channel": channel,
                    "data": 1,
                }
            )

    async def unsubscribe(
        self,
        *channels: str,
    ) -> object:
        self.unsubscribed.extend(channels)
        return None

    async def get_message(
        self,
        **kwargs: object,
    ) -> Mapping[str, object] | None:
        self.get_message_calls.append(dict(kwargs))

        if self.messages:
            return self.messages.pop(0)

        return None

    async def aclose(self) -> None:
        self.closed = True


class FakeSubscriberClient:
    """Return one predetermined Pub/Sub object."""

    def __init__(
        self,
        pubsub: FakePubSub,
    ) -> None:
        self._pubsub = pubsub
        self.kwargs: (
            dict[
                str,
                object,
            ]
            | None
        ) = None

    def pubsub(
        self,
        **kwargs: object,
    ) -> FakePubSub:
        self.kwargs = dict(kwargs)
        return self._pubsub


def build_coordinator(
    pubsub: FakePubSub,
) -> tuple[
    RedisRuntimeEventCoordinator,
    FakePublisher,
    FakeSubscriberClient,
]:
    """Build a Redis coordinator entirely from test doubles."""

    publisher = FakePublisher()
    subscriber_client = FakeSubscriberClient(pubsub)

    coordinator = RedisRuntimeEventCoordinator(
        publisher,
        subscriber_client,
    )

    return (
        coordinator,
        publisher,
        subscriber_client,
    )


def test_notify_publishes_minimal_event_locator() -> None:
    """Redis messages should contain no event payload or model state."""

    pubsub = FakePubSub()

    (
        coordinator,
        publisher,
        _,
    ) = build_coordinator(pubsub)

    experiment_id = uuid4()

    coordinator.notify(
        EventNotification(
            experiment_id=experiment_id,
            sequence=9,
        )
    )

    assert len(publisher.published) == 1

    channel, message = publisher.published[0]

    assert channel == (event_notification_channel(experiment_id))

    payload = json.loads(message)

    assert payload == {
        "experiment_id": str(experiment_id),
        "sequence": 9,
    }


def test_subscription_is_confirmed_before_listener_is_yielded() -> None:
    """The adapter should consume Redis subscription confirmation first."""

    async def scenario() -> None:
        pubsub = FakePubSub()

        (
            coordinator,
            _,
            subscriber_client,
        ) = build_coordinator(pubsub)

        experiment_id = uuid4()
        channel = event_notification_channel(experiment_id)

        async with coordinator.subscribe(experiment_id):
            assert pubsub.subscribed == [channel]

            assert subscriber_client.kwargs == {"ignore_subscribe_messages": False}

            assert pubsub.get_message_calls[0] == {
                "ignore_subscribe_messages": False,
                "timeout": None,
            }

    asyncio.run(scenario())


def test_listener_decodes_matching_notification() -> None:
    """A subscribed listener should decode its experiment notification."""

    async def scenario() -> None:
        pubsub = FakePubSub()
        coordinator, _, _ = build_coordinator(pubsub)

        experiment_id = uuid4()

        async with coordinator.subscribe(experiment_id) as listener:
            pubsub.messages.append(
                {
                    "type": "message",
                    "channel": (event_notification_channel(experiment_id)),
                    "data": json.dumps(
                        {
                            "experiment_id": str(experiment_id),
                            "sequence": 4,
                        }
                    ),
                }
            )

            notification = await listener.wait(wait_seconds=0.25)

        assert notification == (
            EventNotification(
                experiment_id=experiment_id,
                sequence=4,
            )
        )

    asyncio.run(scenario())


def test_listener_rejects_notification_for_another_experiment() -> None:
    """A mismatched payload must not become a valid wake notification."""

    async def scenario() -> None:
        pubsub = FakePubSub()
        coordinator, _, _ = build_coordinator(pubsub)

        expected_experiment = uuid4()

        async with coordinator.subscribe(expected_experiment) as listener:
            pubsub.messages.append(
                {
                    "type": "message",
                    "channel": (event_notification_channel(expected_experiment)),
                    "data": json.dumps(
                        {
                            "experiment_id": str(uuid4()),
                            "sequence": 3,
                        }
                    ),
                }
            )

            notification = await listener.wait(wait_seconds=0.25)

        assert notification is None

    asyncio.run(scenario())


def test_subscription_cleanup_unsubscribes_and_closes() -> None:
    """Leaving the subscription context should release Pub/Sub resources."""

    async def scenario() -> None:
        pubsub = FakePubSub()
        coordinator, _, _ = build_coordinator(pubsub)

        experiment_id = uuid4()
        channel = event_notification_channel(experiment_id)

        async with coordinator.subscribe(experiment_id):
            assert not pubsub.closed

        assert pubsub.unsubscribed == [channel]
        assert pubsub.closed

    asyncio.run(scenario())


def test_get_redis_url_returns_none_when_unconfigured(
    monkeypatch,
) -> None:
    """Redis coordination should remain optional."""

    monkeypatch.delenv(
        REDIS_URL_ENV,
        raising=False,
    )

    assert get_redis_url() is None


def test_get_redis_url_strips_configured_value(
    monkeypatch,
) -> None:
    """Whitespace should not become part of the Redis URL."""

    monkeypatch.setenv(
        REDIS_URL_ENV,
        "  redis://localhost:6379/0  ",
    )

    assert get_redis_url() == ("redis://localhost:6379/0")
