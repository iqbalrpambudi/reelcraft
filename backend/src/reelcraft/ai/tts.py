import base64
import hashlib
import io
import subprocess
import wave

import httpx
from google import genai
from google.genai import errors, types

from reelcraft.ai.models import TIMEOUT, ProviderUnavailable, error_kind
from reelcraft.core.config import get_settings
from reelcraft.core.errors import ReelcraftError
from reelcraft.media.audio import tidy
from reelcraft.media.tools import require
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope

RATE = 24_000  # Gemini TTS returns raw 16-bit mono PCM at this rate


def synthesize(text: str, voice: str | None = None) -> bytes:
    """Narration as WAV bytes, with the TTS model and voice from Settings (`voice` overrides)."""
    with session_scope() as s:
        spec = settings.get(s, "tts_model") or ""
        voice = voice or settings.get(s, "tts_voice") or ""
        key = settings.get(s, "gemini_api_key")
        engine = settings.get(s, "tts_engine")
        router = settings.get(s, "ninerouter_tts_model")
        router_voice = settings.get(s, "ninerouter_tts_voice")
        router_key = settings.get(s, "ninerouter_tts_api_key")
        base = settings.get(s, "ninerouter_base_url") or ""
    if engine == "9router":
        if not router:
            raise ReelcraftError("Model 9router TTS belum dipilih. Pilih di Settings > Voice.")
        return _wav(tidy(_router(base, router_key, router, router_voice, text), RATE))
    provider, _, name = spec.partition(":")
    if provider != "google" or not name:
        raise ReelcraftError(f"Model TTS '{spec}' tidak didukung. Format: google:<model>")
    if not key:
        raise ReelcraftError("Gemini API key belum diatur. Isi di Settings.")
    return _wav(tidy(_gemini(key, name, voice, text), RATE))


_WHAT_SOUNDS = (
    "tts_engine",
    "tts_model",
    "ninerouter_tts_model",
    "ninerouter_tts_voice",
    "ninerouter_base_url",
)


def sample(text: str, voice: str) -> bytes:
    """`synthesize`, kept on disk by what decides the sound (text, voices, models): a repeated
    sample costs no request. Keys and a bad run are never part of it; only a success is saved."""
    with session_scope() as s:
        parts = [text, voice, *(settings.get(s, k) or "" for k in _WHAT_SOUNDS)]
    name = hashlib.sha256("\0".join(parts).encode()).hexdigest()[:24]
    path = get_settings().data_dir / "voice-samples" / f"{name}.wav"
    if path.exists():
        return path.read_bytes()
    audio = synthesize(text, voice)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(audio)
    return audio


def router_tts_models(base_url: str, key: str | None) -> list[str]:
    """Text-to-speech models the 9router gateway serves; empty when it cannot be reached."""
    try:
        res = httpx.get(f"{base_url.rstrip('/')}/models/tts", headers=_auth(key), timeout=3)
        res.raise_for_status()
        return sorted(m["id"] for m in res.json()["data"])
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return []


def _auth(key: str | None) -> dict[str, str]:
    return {"Authorization": f"Bearer {key}"} if key else {}


def _router(base: str, key: str | None, model: str, voice: str | None, text: str) -> bytes:
    """16-bit mono PCM at RATE from 9router's /audio/speech (any format it answers is converted).
    Its `model` is the voice id; the voice is appended as model/voice, e.g. tts-1/alloy."""
    url = f"{base.rstrip('/')}/audio/speech"
    body = {"model": f"{model}/{voice}" if voice else model, "input": text}
    try:
        res = httpx.post(
            url, params={"response_format": "json"}, json=body, headers=_auth(key), timeout=TIMEOUT
        )
    except httpx.TransportError as e:  # timeouts included
        raise ProviderUnavailable(f"9router TTS tidak bisa dihubungi di {url}: {e}") from e
    if res.is_error:
        raise error_kind(res.status_code)(
            f"9router TTS menolak permintaan ({res.status_code}): {res.text[:300]}"
        )
    audio = res.json().get("audio")
    if not audio:
        raise ReelcraftError("9router TTS tidak mengembalikan audio. Coba lagi atau ganti model.")
    out = subprocess.run(
        [
            require("ffmpeg"),
            "-v",
            "error",
            "-i",
            "-",
            "-f",
            "s16le",
            "-ac",
            "1",
            "-ar",
            str(RATE),
            "-",
        ],
        input=base64.b64decode(audio),
        capture_output=True,
    )
    if out.returncode:
        raise ReelcraftError(f"Audio dari 9router tidak bisa dibaca: {out.stderr.decode()[-300:]}")
    return out.stdout


def _gemini(key: str, model: str, voice: str, text: str) -> bytes:
    config = types.GenerateContentConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice)
            )
        ),
    )
    # Kept in a name: a dropped Client closes its connection. Timeout is in milliseconds.
    client = genai.Client(api_key=key, http_options=types.HttpOptions(timeout=TIMEOUT * 1000))
    try:
        response = client.models.generate_content(model=model, contents=text, config=config)
    except errors.APIError as e:
        raise error_kind(e.code)(f"TTS menolak permintaan ({e.code}): {e.message}") from e
    except httpx.TransportError as e:  # timeouts included
        raise ProviderUnavailable(f"TTS tidak bisa dihubungi: {e}") from e
    parts = (response.candidates or [None])[0]
    for part in (parts and parts.content and parts.content.parts) or []:
        if part.inline_data and part.inline_data.data:
            return part.inline_data.data
    raise ReelcraftError("TTS tidak mengembalikan audio. Coba lagi atau ganti voice.")


def _wav(pcm: bytes) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm)
    return out.getvalue()
