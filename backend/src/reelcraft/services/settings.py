import tempfile
from pathlib import Path

from pydantic import BaseModel
from pydantic_ai import Agent
from sqlalchemy.orm import Session

from reelcraft.ai import cli
from reelcraft.ai.cli import ProviderInfo
from reelcraft.ai.models import ai_errors, llm_model, router_models, vision_model
from reelcraft.ai.tts import router_tts_models
from reelcraft.core.errors import ReelcraftError
from reelcraft.core.secrets import mask
from reelcraft.media import render, subtitles
from reelcraft.pipeline.steps.render import karaoke_args, look, mark_of
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope


class SettingOut(BaseModel):
    key: str
    label: str
    help: str
    group: str
    section: str
    secret: bool
    value: str | None  # secrets are masked
    source: settings.Source
    default: str | None
    kind: str
    options: tuple[str, ...]
    option_help: dict[str, str]
    min: int
    max: int
    unit: str


class AICheck(BaseModel):
    role: str
    model: str
    ok: bool
    message: str


def list_all(session: Session) -> list[SettingOut]:
    out = []
    for spec in settings.SPECS.values():
        value, source = settings.resolve(session, spec.key)
        options = spec.options
        if spec.key == "ninerouter_tts_model":  # as served right now
            base = settings.get(session, "ninerouter_base_url") or ""
            options = tuple(
                router_tts_models(base, settings.get(session, "ninerouter_tts_api_key"))
            )
        out.append(
            SettingOut(
                key=spec.key,
                label=spec.label,
                help=spec.help,
                group=spec.group,
                section=spec.section,
                secret=spec.secret,
                value=mask(value) if spec.secret and value else value,
                source=source,
                default=spec.default,
                kind=spec.kind,
                options=options,
                option_help=spec.option_help,
                min=spec.min,
                max=spec.max,
                unit=spec.unit,
            )
        )
    return out


def update(session: Session, values: dict[str, str | None]) -> list[SettingOut]:
    """Save several settings at once; a blank or null value falls back to env / default."""
    for key, value in values.items():
        settings.put(session, key, value)
    session.flush()
    return list_all(session)


CHECKS = {"llm_model": ("LLM", llm_model), "vision_model": ("Visual tagger", vision_model)}


def check_ai(key: str) -> AICheck:
    """One tiny text request to the model of `key`, so a wrong provider or model name shows up
    before a long run. The visual tagger is not sent an image: this proves the connection only."""
    if key not in CHECKS:
        raise ReelcraftError(f"Tidak bisa diuji: {key}. Pilihan: {', '.join(CHECKS)}")
    role, make = CHECKS[key]
    with session_scope() as s:
        spec = settings.get(s, key) or ""
    try:
        with ai_errors():
            reply = Agent(make()).run_sync("Balas hanya dengan kata: OK").output
        return AICheck(role=role, model=spec, ok=True, message=str(reply).strip())
    except ReelcraftError as e:
        return AICheck(role=role, model=spec, ok=False, message=str(e))


def providers(session: Session) -> list[ProviderInfo]:
    """AI providers to pick from: the 9router gateway and the CLIs found on this machine.
    Only reported; the model settings are left as they are."""
    router, router_vision, why = router_models(
        settings.get(session, "ninerouter_base_url") or "",
        settings.get(session, "ninerouter_api_key"),
    )
    return [
        ProviderInfo(provider="9router", label="9router", available=bool(router), models=router,
                     vision_models=router_vision, message=why),
        *cli.detect(),
    ]  # fmt: skip


def style_preview(session: Session, over: dict[str, str | None]) -> bytes:
    """A PNG of sample subtitles and the watermark as a render would draw them, with the
    unsaved values in `over` applied on top of the saved settings."""
    v = look(session, over)
    mark = mark_of(v)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        subtitles.karaoke(
            render.SAMPLE,
            v["subtitle_font"],
            v["subtitle_color"],
            work / "subs.ass",
            **karaoke_args(v),
        )
        render.still(work, work / "out.png", v["watermark"] or None, mark)
        return (work / "out.png").read_bytes()
