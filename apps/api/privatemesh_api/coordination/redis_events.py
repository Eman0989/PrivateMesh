"""Redis-backed wake notifications for durable experiment events."""

import asyncio
import json
from collections.abc import (
    AsyncIterator,
    Mapping,
)
from contextlib import asynccontextmanager
from typing import Protocol
from uuid import UUID

from redis import Redis
from redis.asyncio import Redis as AsyncRedis

from privatemesh_api.coordination.events import (
    EventNotification,
    EventNotificationListener,
)

CHANNEL_PREFIX = "privatemesh:events:"
SUBSCRIPTION_CONFIRMATION_WAIT_SECONDS = 5.0


class _RedisPublisher(Protocol):
    """Minimal synchronous Redis publishing surface."""

    def publish(
        self,
        channel: str,
        message: str,
    ) -> int:
        """Publish a message and return the subscriber count."""
        ...


class _RedisPubSub(Protocol):
    """Minimal asynchronous Redis Pub/Sub surface."""

    async def subscribe(
        self,
        *channels: str,
    ) -> None:
        """Subscribe to channels."""
        ...

    async def unsubscribe(
        self,
        *channels: str,
    ) -> object:
        """Unsubscribe from channels."""
        ...

    async def get_message(
        self,
        **kwargs: object,
    ) -> Mapping[str, object] | None:
        """Return the next Pub/Sub message."""
        ...

    async def aclose(self) -> None:
        """Close the Pub/Sub connection."""
        ...


class _RedisSubscriberClient(Protocol):
    """Minimal Redis client surface used to create Pub/Sub objects."""

    def pubsub(
        self,
        **kwargs: object,
    ) -> _RedisPubSub:
        """Create a Pub/Sub connection."""
        ...


def event_notification_channel(
    experiment_id: UUID,
) -> str:
    """Return the Redis channel used for one experiment."""

    return f"{CHANNEL_PREFIX}{experiment_id}"


def _message_text(
    value: object,
) -> str | None:
    """Normalize a Redis response value to text."""

    if isinstance(
        value,
        bytes,
    ):
        try:
            return value.decode("utf-8")
        except UnicodeDecodeError:
            return None

    if isinstance(
        value,
        str,
    ):
        return value

    return None


def _serialize_notification(
    notification: EventNotification,
) -> str:
    """Serialize only the durable event locator needed for a wake-up."""

    return json.dumps(
        {
            "experiment_id": str(notification.experiment_id),
            "sequence": notification.sequence,
        },
        separators=(",", ":"),
    )


def _deserialize_notification(
    value: object,
    *,
    expected_experiment_id: UUID,
) -> EventNotification | None:
    """Parse and validate one Redis wake notification."""

    text = _message_text(value)

    if text is None:
        return None

    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        return None

    if not isinstance(
        payload,
        dict,
    ):
        return None

    try:
        experiment_id = UUID(str(payload["experiment_id"]))
        sequence = int(payload["sequence"])
    except (
        KeyError,
        TypeError,
        ValueError,
    ):
        return None

    if experiment_id != expected_experiment_id or sequence < 1:
        return None

    return EventNotification(
        experiment_id=experiment_id,
        sequence=sequence,
    )


class _RedisEventNotificationListener:
    """Read experiment-scoped wake notifications from Redis Pub/Sub."""

    def __init__(
        self,
        pubsub: _RedisPubSub,
        experiment_id: UUID,
    ) -> None:
        self._pubsub = pubsub
        self._experiment_id = experiment_id

    async def wait(
        self,
        *,
        wait_seconds: float | None = None,
    ) -> EventNotification | None:
        """Wait for the next valid wake notification."""

        message = await self._pubsub.get_message(
            ignore_subscribe_messages=True,
            timeout=wait_seconds,
        )

        if message is None:
            return None

        if _message_text(message.get("type")) != "message":
            return None

        return _deserialize_notification(
            message.get("data"),
            expected_experiment_id=(self._experiment_id),
        )


async def _confirm_subscription(
    pubsub: _RedisPubSub,
    channel: str,
) -> None:
    """Wait until Redis confirms that the channel subscription is active."""

    async with asyncio.timeout(SUBSCRIPTION_CONFIRMATION_WAIT_SECONDS):
        while True:
            message = await pubsub.get_message(
                ignore_subscribe_messages=False,
                timeout=None,
            )

            if message is None:
                continue

            message_type = _message_text(message.get("type"))
            message_channel = _message_text(message.get("channel"))

            if message_type == "subscribe" and message_channel == channel:
                return


class RedisRuntimeEventCoordinator:
    """Coordinate wake-ups across API processes through Redis Pub/Sub."""

    def __init__(
        self,
        publisher: _RedisPublisher,
        subscriber_client: _RedisSubscriberClient,
    ) -> None:
        self._publisher = publisher
        self._subscriber_client = subscriber_client

    @classmethod
    def from_url(
        cls,
        redis_url: str,
    ) -> "RedisRuntimeEventCoordinator":
        """Build synchronous publishing and asynchronous subscription clients."""

        if not redis_url.strip():
            raise ValueError("Redis URL must not be empty.")

        publisher = Redis.from_url(
            redis_url,
            decode_responses=True,
        )
        subscriber_client = AsyncRedis.from_url(
            redis_url,
            decode_responses=True,
        )

        return cls(
            publisher,
            subscriber_client,
        )

    def notify(
        self,
        notification: EventNotification,
    ) -> None:
        """Publish a minimal wake notification after durable persistence."""

        self._publisher.publish(
            event_notification_channel(notification.experiment_id),
            _serialize_notification(notification),
        )

    @asynccontextmanager
    async def subscribe(
        self,
        experiment_id: UUID,
    ) -> AsyncIterator[EventNotificationListener]:
        """Subscribe to one experiment and confirm readiness before yielding."""

        channel = event_notification_channel(experiment_id)

        pubsub = self._subscriber_client.pubsub(ignore_subscribe_messages=False)

        await pubsub.subscribe(channel)

        try:
            await _confirm_subscription(
                pubsub,
                channel,
            )

            yield (
                _RedisEventNotificationListener(
                    pubsub,
                    experiment_id,
                )
            )
        finally:
            await pubsub.unsubscribe(channel)
            await pubsub.aclose()
