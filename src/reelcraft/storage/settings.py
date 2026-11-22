from dataclasses import dataclass, replace
from typing import Literal

from sqlalchemy.orm import Session

from reelcraft.core.config import get_settings
from reelcraft.core.errors import ReelcraftError
from reelcraft.core.secrets import decrypt, encrypt
from reelcraft.storage.models import Setting

Source = Literal["db", "env", "default", "unset"]


@dataclass(frozen=True)
class Spec:
    key: str
    label: str
    secret: bool = False
    default: str | None = None
    help: str = ""
    group: str = ""


# Grouped as the settings page shows them
_GROUPS: dict[str, list[Spec]] = {
    "AI": [
        Spec(
            "gemini_api_key",
            "Gemini API key",
            secret=True,
            help="Create one at aistudio.google.com/apikey",
        ),
        Spec("openai_api_key", "OpenAI-compatible API key", secret=True),
        Spec(
            "openai_base_url",
            "OpenAI-compatible base URL",
            help="Leave empty for api.openai.com; set it for OpenRouter, Ollama, LM Studio, etc.",
        ),
        Spec(
            "text_model",
            "Text model",
            default="google:gemini-flash-latest",
            help="Format provider:model; provider = google, openai, claude-code or antigravity "
            "(the last two use your installed CLI's subscription). Used for scripts and ideas.",
        ),
        Spec(
            "vision_model",
            "Vision model",
            default="google:gemini-flash-lite-latest",
            help="Format provider:model, as for the text model. Used to describe scenes.",
        ),
    ],
    "Voice & subtitles": [
        Spec(
            "tts_model",
            "Voice model (TTS)",
            default="google:gemini-3.8-flash-tts",
            help="Format provider:model. Provider is google (the CLIs cannot speak).",
        ),
        Spec(
            "tts_voice",
            "TTS voice",
            default="Kore",
            help="Gemini voice name, e.g. Kore, Puck, Charon, Aoede.",
        ),
        Spec(
            "whisper_model",
            "faster-whisper model",
            default="small",
            help="For word timestamps: tiny, base, small, medium, large-v3. Downloaded once.",
        ),
        Spec("subtitle_font", "Subtitle font", default="Arial", help="An installed font."),
        Spec(
            "subtitle_words",
            "Subtitle words",
            default="1",
            help="Words on screen at once: 1 (white, like popular Shorts), 2 or 3.",
        ),
        Spec(
            "subtitle_color",
            "Active word color",
            default="#FFE600",
            help="Color of the word being spoken when 2-3 words show, #RRGGBB.",
        ),
    ],
    "Video": [
        Spec(
            "background",
            "Video background",
            default="smart",
            help="smart (crops to the subject), blur, cover (cropped to fill), or #RRGGBB.",
        ),
        Spec(
            "watermark",
            "Watermark",
            help="Text that hops between the top corners and the centre. Leave empty for none.",
        ),
        Spec(
            "subscribe_name",
            "Subscribe popup",
            help="Channel name on a subscribe button shown near the end. Leave empty for none.",
        ),
    ],
    "Footage search": [
        Spec(
            "pexels_api_key",
            "Pexels API key",
            secret=True,
            help="For footage search. Free at pexels.com/api",
        ),
        Spec(
            "pixabay_api_key",
            "Pixabay API key",
            secret=True,
            help="For footage search. Free at pixabay.com/api/docs",
        ),
    ],
    "Publishing": [
        Spec(
            "youtube_client_id",
            "YouTube OAuth client ID",
            help="Google Cloud > Credentials > OAuth client (Web). Redirect URI: see above.",
        ),
        Spec("youtube_client_secret", "YouTube OAuth client secret", secret=True),
        Spec(
            "facebook_app_id",
            "Facebook App ID",
            help="developers.facebook.com, Facebook Login product. Redirect URI: see above.",
        ),
        Spec("facebook_app_secret", "Facebook App secret", secret=True),
    ],
    "Explainer": [
        Spec(
            "claude_video_home",
            "claude-video folder",
            help="Path of the claude-video engine that renders explainer projects. "
            "Empty: CLAUDE_VIDEO_HOME, else the claude-video/ folder of this repo.",
        ),
        Spec(
            "explainer_model",
            "Storyboard model",
            default="opus",
            help="Claude Code model that writes storyboards: opus, sonnet, or a full model id.",
        ),
    ],
    "Autopilot": [
        Spec(
            "autopilot",
            "Autopilot",
            default="off",
            help="on: makes videos at production times and posts them to slots. off: disabled.",
        ),
        Spec(
            "autopilot_kind",
            "Autopilot video type",
            default="reel",
            help="reel: cut from licensed footage. explainer: animated by claude-video; its "
            "voice-over spends ElevenLabs credits with nobody approving the storyboard.",
        ),
        Spec(
            "autopilot_style",
            "Autopilot explainer style",
            default="auto",
            help="Style of autopilot explainers, as on an explainer project (auto, globe, …).",
        ),
        Spec(
            "autopilot_niche",
            "Autopilot niche",
            default="Fakta unik seputar kerajinan, proses pembuatan, pertanian, dan industri.",
            help="Channel theme; AI picks ideas within it.",
        ),
        Spec(
            "autopilot_production",
            "Production times",
            default="12:00,18:00",
            help="Times (HH:MM, this computer's clock) when a new video starts being made.",
        ),
        Spec(
            "autopilot_slots",
            "Posting slots",
            default="07:00,17:00",
            help="Daily publish times (HH:MM). Finished videos fill the nearest free slot.",
        ),
        Spec(
            "autopilot_platforms",
            "Autopilot platforms",
            default="youtube",
            help="youtube, facebook, or both, comma-separated. Accounts must be connected.",
        ),
        Spec(
            "autopilot_pool",
            "Pool size",
            default="4",
            help="Most videos made but not yet scheduled; production pauses when full.",
        ),
    ],
}
SPECS: dict[str, Spec] = {
    s.key: replace(s, group=group) for group, specs in _GROUPS.items() for s in specs
}


def _spec(key: str) -> Spec:
    if key not in SPECS:
        raise ReelcraftError(f"Setting tidak dikenal: {key}. Pilihan: {', '.join(SPECS)}")
    return SPECS[key]


def resolve(session: Session, key: str) -> tuple[str | None, Source]:
    """Value and where it came from: saved (db) > environment / .env > built-in default."""
    spec = _spec(key)
    row = session.get(Setting, key)
    if row:
        return (decrypt(row.value) if spec.secret else row.value), "db"
    env = getattr(get_settings(), key, None)
    if env:
        return env, "env"
    return spec.default, "default" if spec.default else "unset"


def get(session: Session, key: str) -> str | None:
    return resolve(session, key)[0]


def put(session: Session, key: str, value: str | None) -> None:
    """Save a value; None or blank removes it so env / default apply again."""
    spec = _spec(key)
    row = session.get(Setting, key)
    value = value.strip() if value else None
    if not value:
        if row:
            session.delete(row)
    elif row:
        row.value = encrypt(value) if spec.secret else value
    else:
        session.add(Setting(key=key, value=encrypt(value) if spec.secret else value))
    session.flush()  # later reads in the same session must see the change
