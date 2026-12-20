import base64
import io
import wave

import httpx
import pytest

from reelcraft.ai import tts


def _wav_b64() -> str:
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16_000)
        w.writeframes(b"\x00\x10" * 1600)
    return base64.b64encode(out.getvalue()).decode()


def test_router_posts_model_slash_voice_and_returns_pcm(monkeypatch: pytest.MonkeyPatch):
    seen = {}

    def post(url, **kw):
        seen.update(url=url, **kw)
        return httpx.Response(200, json={"audio": _wav_b64(), "format": "wav"})

    monkeypatch.setattr(tts.httpx, "post", post)
    pcm = tts._router("http://x/v1/", "k", "openai/tts-1", "alloy", "hai")
    assert seen["url"] == "http://x/v1/audio/speech"
    assert seen["json"] == {"model": "openai/tts-1/alloy", "input": "hai"}
    assert seen["headers"] == {"Authorization": "Bearer k"}
    assert len(pcm) == 1600 * 2 * tts.RATE // 16_000  # resampled to RATE


def test_router_error_is_readable(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(tts.httpx, "post", lambda *a, **k: httpx.Response(401, text="bad key"))
    with pytest.raises(Exception, match="401"):
        tts._router("http://x/v1", None, "m", None, "hai")


def test_sample_is_synthesized_once(monkeypatch: pytest.MonkeyPatch, tmp_path):
    from reelcraft.core.config import get_settings

    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    calls = []
    monkeypatch.setattr(tts, "synthesize", lambda text, voice: calls.append(voice) or b"wav")
    assert tts.sample("hai", "Kore") == tts.sample("hai", "Kore") == b"wav"
    tts.sample("hai", "Puck")
    assert calls == ["Kore", "Puck"]
