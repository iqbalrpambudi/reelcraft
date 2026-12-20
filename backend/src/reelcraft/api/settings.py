from typing import Annotated

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from reelcraft.ai.tts import sample
from reelcraft.api.deps import get_session
from reelcraft.services import settings
from reelcraft.services.settings import AICheck, ProviderInfo, SettingOut

SAMPLE_LINE = "Halo, ini contoh suara narasi untuk videomu. Dengarkan apakah nadanya cocok."

router = APIRouter(prefix="/settings", tags=["settings"])
Db = Annotated[Session, Depends(get_session)]


@router.get("")
def list_settings(db: Db) -> list[SettingOut]:
    return settings.list_all(db)


@router.patch("")
def update_settings(values: dict[str, str | None], db: Db) -> list[SettingOut]:
    return settings.update(db, values)


@router.post("/check-ai/{key}")
def check_ai(key: str) -> AICheck:
    return settings.check_ai(key)


@router.get("/ai-providers")
def list_ai_providers(db: Db) -> list[ProviderInfo]:
    """Providers for the text/vision models, with the Claude Code / Antigravity CLIs detected
    on this machine and their models."""
    return settings.providers(db)


@router.post(
    "/style-preview", response_class=Response, responses={200: {"content": {"image/png": {}}}}
)
def style_preview(values: dict[str, str | None], db: Db) -> Response:
    """Sample subtitles and watermark drawn as a render does, with unsaved values on top."""
    return Response(settings.style_preview(db, values), media_type="image/png")


class VoiceSample(BaseModel):
    voice: str = Field(min_length=1)


@router.post(
    "/voice-sample", response_class=Response, responses={200: {"content": {"audio/wav": {}}}}
)
def voice_sample(body: VoiceSample) -> Response:
    """A short line read in `voice` (unsaved, so it can be heard before Save)."""
    return Response(sample(SAMPLE_LINE, body.voice), media_type="audio/wav")
