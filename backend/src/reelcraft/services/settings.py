from pydantic import BaseModel
from pydantic_ai import Agent
from sqlalchemy.orm import Session

from reelcraft.ai import cli
from reelcraft.ai.cli import ProviderInfo
from reelcraft.ai.models import ai_errors, configured_model
from reelcraft.core.errors import ReelcraftError
from reelcraft.core.secrets import mask
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope


class SettingOut(BaseModel):
    key: str
    label: str
    help: str
    group: str
    secret: bool
    value: str | None  # secrets are masked
    source: settings.Source
    default: str | None


class AICheck(BaseModel):
    model: str
    ok: bool
    message: str


def list_all(session: Session) -> list[SettingOut]:
    out = []
    for spec in settings.SPECS.values():
        value, source = settings.resolve(session, spec.key)
        out.append(
            SettingOut(
                key=spec.key,
                label=spec.label,
                help=spec.help,
                group=spec.group,
                secret=spec.secret,
                value=mask(value) if spec.secret and value else value,
                source=source,
                default=spec.default,
            )
        )
    return out


def update(session: Session, values: dict[str, str | None]) -> list[SettingOut]:
    """Save several settings at once; a blank or null value falls back to env / default."""
    for key, value in values.items():
        settings.put(session, key, value)
    session.flush()
    return list_all(session)


def check_ai() -> AICheck:
    """One tiny request, so a wrong key or model name shows up before a long run."""
    with session_scope() as s:
        spec = settings.get(s, "ai_model") or ""
    try:
        with ai_errors():
            reply = Agent(configured_model()).run_sync("Balas hanya dengan kata: OK").output
        return AICheck(model=spec, ok=True, message=str(reply).strip())
    except ReelcraftError as e:
        return AICheck(model=spec, ok=False, message=str(e))


def providers(session: Session) -> list[ProviderInfo]:
    """AI providers to pick from: the API ones (usable once their key is set) and the CLIs
    found on this machine. Only reported; the model settings are left as they are."""
    gemini = bool(settings.get(session, "gemini_api_key"))
    openai = bool(
        settings.get(session, "openai_api_key") or settings.get(session, "openai_base_url")
    )
    return [
        ProviderInfo(provider="google", label="Gemini API", available=gemini, models=[],
                     message="" if gemini else "Set the Gemini API key"),
        ProviderInfo(provider="openai", label="OpenAI-compatible API", available=openai, models=[],
                     message="" if openai else "Set the OpenAI key or base URL"),
        *cli.detect(),
    ]  # fmt: skip
