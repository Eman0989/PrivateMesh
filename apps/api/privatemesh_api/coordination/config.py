"""Configuration for optional Redis runtime coordination."""

import os

REDIS_URL_ENV = "PRIVATEMESH_REDIS_URL"


def get_redis_url() -> str | None:
    """Return the configured Redis URL, if runtime coordination is enabled."""

    configured_url = os.getenv(REDIS_URL_ENV)

    if configured_url is None:
        return None

    configured_url = configured_url.strip()

    return configured_url or None
