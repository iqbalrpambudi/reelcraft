from dataclasses import dataclass, field, replace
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
    section: str = ""  # heading inside the tab, when it has several parts
    # How the dashboard edits it: text, slider (min..max, unit), color, choice (only `options`),
    # combo (`options` suggested, anything allowed), background (a choice or a colour)
    kind: str = "text"
    options: tuple[str, ...] = ()
    option_help: dict[str, str] = field(default_factory=dict)
    min: int = 0
    max: int = 100
    unit: str = ""


DEFAULT_MODEL = "claude-code:sonnet"
VOICES = (  # Gemini prebuilt voices
    "Zephyr", "Puck", "Charon", "Kore", "Fenrir", "Leda", "Orus", "Aoede", "Callirrhoe",
    "Autonoe", "Enceladus", "Iapetus", "Umbriel", "Algieba", "Despina", "Erinome", "Algenib",
    "Rasalgethi", "Laomedeia", "Achernar", "Alnilam", "Schedar", "Gacrux", "Pulcherrima",
    "Achird", "Zubenelgenubi", "Vindemiatrix", "Sadachbia", "Sadaltager", "Sulafat",
)  # fmt: skip
FONTS = ("Plus Jakarta Sans", "Montserrat", "Oswald", "Arial")  # the first three ship with the app

# Grouped as the settings page shows them
_GROUPS: dict[str, list[Spec]] = {
    "AI": [
        Spec(
            "ninerouter_base_url",
            "Base URL",
            section="9router",
            default="http://localhost:20128/v1",
            help="Local 9router gateway (OpenAI-compatible); its models are listed in the pickers.",
        ),
        Spec(
            "ninerouter_api_key",
            "API key",
            secret=True,
            section="9router",
            help="Only if 9router asks.",
        ),
        Spec(
            "llm_model",
            "Model",
            section="LLM",
            default=DEFAULT_MODEL,
            help="Writes the story and script and directs the video. Format provider:model; "
            "provider = 9router, claude-code or antigravity.",
        ),
        Spec(
            "vision_model",
            "Model",
            section="Visual tagger",
            default=DEFAULT_MODEL,
            help="Looks at scene frames to describe, tag and crop them; needs a model with vision. "
            "Same providers as the LLM.",
        ),
    ],
    "Posting": [
        Spec(
            "eksis_api_key",
            "API key",
            secret=True,
            section="eksis",
            help="Key eksis_sk_... from eksis.io (API & MCP). Needs a paid eksis plan.",
        ),
        Spec(
            "eksis_channels",
            "Channel ids",
            section="eksis",
            help="Comma-separated eksis channel ids that receive the video.",
        ),
    ],
    "Voice": [
        Spec(
            "tts_engine",
            "Engine",
            section="Gemini TTS",
            default="gemini",
            help="Which engine speaks: gemini or 9router (a checkbox on each section).",
        ),
        Spec(
            "gemini_api_key",
            "Gemini API key",
            secret=True,
            section="Gemini TTS",
            help="Create one at aistudio.google.com/apikey",
        ),
        Spec(
            "tts_model",
            "Voice model (TTS)",
            section="Gemini TTS",
            default="google:gemini-3.8-flash-tts",
            help="Format provider:model. Provider is google (the CLIs cannot speak).",
        ),
        Spec(
            "tts_voice",
            "TTS voice",
            kind="combo",
            options=VOICES,
            section="Gemini TTS",
            default="Kore",
            help="Gemini voice name, e.g. Kore, Puck, Charon, Aoede.",
        ),
        Spec(
            "ninerouter_tts_api_key",
            "API key",
            secret=True,
            section="9router TTS",
            help="Only if 9router asks. Sent to {9router Base URL}/audio/speech "
            "(default http://localhost:20128/v1/audio/speech).",
        ),
        Spec(
            "ninerouter_tts_model",
            "Model",
            kind="combo",
            section="9router TTS",
            help="Voice model served by 9router (its /models/tts).",
        ),
        Spec(
            "ninerouter_tts_voice",
            "Voice",
            section="9router TTS",
            help="Optional voice id, sent as model/voice (e.g. alloy for openai/tts-1). "
            "Leave empty for the model's own voice.",
        ),
    ],
    "Subtitles": [
        Spec(
            "whisper_model",
            "faster-whisper model",
            kind="choice",
            options=("tiny", "base", "small", "medium", "large-v3"),
            section="Timing",
            default="small",
            help="Times each word. Bigger is more accurate and slower; downloaded once.",
        ),
        Spec(
            "subtitle_font",
            "Subtitle font",
            kind="combo",
            options=FONTS,
            section="Style",
            default="Arial",
            help="Bundled: Plus Jakarta Sans, Montserrat, Oswald; or any installed font.",
        ),
        Spec(
            "subtitle_size",
            "Subtitle size",
            kind="slider",
            min=10,
            max=200,
            unit="px",
            section="Style",
            default="64",
            help="On the 1080x1920 frame.",
        ),
        Spec(
            "subtitle_text_color",
            "Text color",
            kind="color",
            section="Style",
            default="#FFFFFF",
            help="Color of the letters.",
        ),
        Spec(
            "subtitle_position",
            "Vertical position",
            kind="slider",
            min=10,
            max=95,
            unit="%",
            section="Style",
            default="75",
            help="Where the bottom of the subtitle sits, from the top of the frame. Shorts and "
            "Reels cover the bottom quarter with their buttons.",
        ),
        Spec(
            "subtitle_outline",
            "Outline",
            kind="slider",
            min=0,
            max=20,
            unit="px",
            section="Style",
            default="3",
            help="Edge around the letters; 0 for none.",
        ),
        Spec(
            "subtitle_opacity",
            "Opacity",
            kind="slider",
            min=0,
            max=100,
            unit="%",
            section="Style",
            default="100",
            help="100 is solid.",
        ),
        Spec(
            "subtitle_words",
            "Subtitle words",
            kind="choice",
            options=("1", "2", "3"),
            section="Style",
            default="1",
            help="Words on screen at once. 1 stays in the text color, like popular Shorts.",
        ),
        Spec(
            "subtitle_color",
            "Active word color",
            kind="color",
            section="Style",
            default="#FFE600",
            help="Color of the word being spoken when 2 or 3 words show.",
        ),
    ],
    "Branding": [
        Spec(
            "watermark",
            "Watermark",
            section="Watermark",
            help="Text laid over the whole video. Leave empty for none.",
        ),
        Spec(
            "watermark_position",
            "Position",
            kind="choice",
            options=("hop", "top-left", "top-center", "top-right", "center"),
            section="Watermark",
            default="hop",
            help="hop moves it between top-left, top-right and center every 5 seconds, so it "
            "is hard to crop out.",
        ),
        Spec(
            "watermark_font",
            "Font",
            kind="combo",
            options=FONTS,
            section="Watermark",
            default="Arial",
            help="Bundled: Plus Jakarta Sans, Montserrat, Oswald; or any installed font.",
        ),
        Spec(
            "watermark_size",
            "Size",
            kind="slider",
            min=10,
            max=200,
            unit="px",
            section="Watermark",
            default="40",
            help="On the 1080x1920 frame.",
        ),
        Spec(
            "watermark_outline",
            "Outline",
            kind="slider",
            min=0,
            max=20,
            unit="px",
            section="Watermark",
            default="2",
            help="Edge around the letters; 0 for none.",
        ),
        Spec(
            "watermark_opacity",
            "Opacity",
            kind="slider",
            min=0,
            max=100,
            unit="%",
            section="Watermark",
            default="85",
            help="100 is solid.",
        ),
        Spec(
            "subscribe_name",
            "Channel name",
            section="Subscribe popup",
            help="Name on a subscribe button shown near the end. Leave empty for none.",
        ),
    ],
    "Reel": [
        Spec(
            "background",
            "Video background",
            kind="background",
            options=("smart", "blur", "cover"),
            section="Background",
            default="smart",
            help="smart crops to the subject; blur keeps the whole clip over a blurred copy; "
            "cover crops to fill; or a solid color.",
        ),
        Spec(
            "post_process",
            "Post-processing",
            kind="choice",
            options=("off", "subtle", "cinematic"),
            section="Post-processing",
            default="subtle",
            help="Preset transformasi visual untuk render final; "
            "preview melewati efek berat agar cepat.",
            option_help={
                "off": "Grade ringan bawaan tanpa motion maupun transisi.",
                "subtle": "Zoom/pan halus 4%, color look hangat, grain tipis, hard cut bersih "
                "(sama dengan preview) — cocok untuk mayoritas video proses agar tetap natural "
                "dan tanpa bleed seperti @fantasyy25.",
                "cinematic": "Gerak 6%, kontras & vignette lebih tegas, variasi transisi 0,22s "
                "(fade, fadeblack, smoothleft) — cocok untuk footage yang datar atau butuh "
                "tampilan lebih berbeda. Preview melewati efek berat.",
            },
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
