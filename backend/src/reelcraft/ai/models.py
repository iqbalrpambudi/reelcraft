import os
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager

import httpx
from pydantic_ai.exceptions import ModelConnectionError, ModelHTTPError, UnexpectedModelBehavior
from pydantic_ai.models import Model
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider
from pydantic_ai.settings import ModelSettings
from sqlalchemy.orm import Session

from reelcraft.ai import cli
from reelcraft.core.errors import ReelcraftError
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope

# Seconds before each retry of a 5xx; "overloaded" came in bursts of tens of seconds when tested
RETRY_WAITS = (5, 15, 45)
# Per request; without it an overloaded provider kept the connection open for many minutes
TIMEOUT = 120

# pydantic-ai prints an observability banner on first run; it would land in CLI output
os.environ.setdefault("PYDANTIC_AI_NO_BANNER", "1")


class QuotaExceeded(ReelcraftError):
    """Provider said 429: retrying right away only burns more quota."""


class ProviderUnavailable(ReelcraftError):
    """5xx (overloaded, internal error): transient, worth retrying after a pause."""


_LIMITS = ModelSettings(timeout=TIMEOUT)


def build(session: Session, spec: str) -> Model:
    """`provider:model` from Settings to a pydantic-ai model with its credentials."""
    provider, _, name = spec.partition(":")
    if not name:
        raise ReelcraftError(f"Model '{spec}' harus berformat provider:model")
    if provider in cli.PROVIDERS:  # the user's Claude Code / Antigravity subscription
        return cli.model(provider, name)
    if provider == "9router":  # local gateway; any model it serves, subscriptions included
        key = settings.get(session, "ninerouter_api_key")
        base_url = settings.get(session, "ninerouter_base_url")
        return OpenAIChatModel(
            name, provider=OpenAIProvider(base_url=base_url, api_key=key or "-"), settings=_LIMITS
        )
    choices = ", ".join(["9router", *cli.PROVIDERS])
    raise ReelcraftError(f"Provider '{provider}' tidak dikenal. Pilihan: {choices}")


def _configured(key: str) -> Model:
    with session_scope() as s:
        spec = settings.get(s, key)
        assert spec is not None  # both have a default
        return build(s, spec)


def llm_model() -> Model:
    """Text model of Settings: story, script, direction."""
    return _configured("llm_model")


def vision_model() -> Model:
    """Image model of Settings (the visual tagger): scene descriptions and crops."""
    return _configured("vision_model")


def router_models(base_url: str, key: str | None) -> tuple[list[str], list[str], str]:
    """(all models, those with vision, why none) served by the 9router gateway."""
    try:
        res = httpx.get(
            f"{base_url.rstrip('/')}/models",
            headers={"Authorization": f"Bearer {key}"} if key else {},
            timeout=3,
        )
        res.raise_for_status()
        data = res.json()["data"]
        return (
            sorted(m["id"] for m in data),
            sorted(m["id"] for m in data if (m.get("capabilities") or {}).get("vision")),
            "",
        )
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as e:
        return [], [], f"9router tidak terjangkau di {base_url} ({type(e).__name__})"


def error_kind(status: int) -> type[ReelcraftError]:
    if status == 429:
        return QuotaExceeded
    return ProviderUnavailable if status >= 500 else ReelcraftError


@contextmanager
def ai_errors() -> Iterator[None]:
    """Provider failures as one readable line instead of an SDK traceback."""
    try:
        yield
    except ModelHTTPError as e:
        body = e.body if isinstance(e.body, dict) else {}
        detail = (body.get("error") or {}).get("message") if body else None
        message = f"AI menolak permintaan ({e.status_code}): {detail or e.message}"
        raise error_kind(e.status_code)(message) from e
    except ModelConnectionError as e:  # timeouts included; transient like a 5xx
        raise ProviderUnavailable(f"AI tidak bisa dihubungi: {e.message}") from e
    except UnexpectedModelBehavior as e:
        raise ReelcraftError(f"Jawaban AI tidak sesuai format: {e}") from e


def retrying[T](call: Callable[[], T]) -> T:
    """`call()`, retried after a pause while the provider is overloaded (5xx); other errors
    (bad key, quota, bad output) are raised right away since retrying won't help."""
    for wait in RETRY_WAITS:
        try:
            return call()
        except ProviderUnavailable:
            time.sleep(wait)
    return call()
