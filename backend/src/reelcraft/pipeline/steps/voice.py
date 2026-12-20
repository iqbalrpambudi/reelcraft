import json
import wave

from reelcraft.ai.models import retrying
from reelcraft.ai.tts import RATE, synthesize
from reelcraft.core.errors import ReelcraftError
from reelcraft.media.audio import anomalies, end_at
from reelcraft.media.transcribe import align, transcribe
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.matching import snap
from reelcraft.storage import script, settings
from reelcraft.storage.db import session_scope

AUDIO, TIMINGS = "voice.wav", "voice.json"
ATTEMPTS = 3  # times the narration is made when it comes out with a burst inside


def run(ctx: StepContext) -> None:
    """Narration audio of the script, plus when each word (and so each segment) is spoken."""
    current = script.load(ctx.project_id)
    if not current or not current.segments:
        raise ReelcraftError("Belum ada naskah. Jalankan step script atau tulis naskah dulu.")
    per_segment = [seg.split() for seg in current.segments]
    audio = ctx.dir / AUDIO
    attempt = 0
    while True:  # at least once, so words and duration are always set below
        attempt += 1
        ctx.progress(5, "Membuat suara")
        audio.write_bytes(retrying(lambda: synthesize("\n\n".join(current.segments))))
        with wave.open(str(audio)) as w:
            duration = w.getnframes() / w.getframerate()

        ctx.progress(40, "Timestamp per kata (model whisper diunduh sekali di awal)")
        with session_scope() as s:
            model = settings.get(s, "whisper_model") or "small"
        heard = transcribe(
            audio, model, lambda pct: ctx.progress(40 + pct // 2, "Timestamp per kata")
        )
        words = align([w for ws in per_segment for w in ws], heard, duration)
        # Nothing is spoken after the last word: cut what the TTS leaves there (its closing burst)
        pcm = end_at(read_pcm(audio), RATE, words[-1].end)
        write_pcm(audio, pcm)
        duration = snap(len(pcm) / 2 / RATE)  # whole video frames, like the clips cut over it
        bad = anomalies(pcm, RATE)
        if not bad or attempt == ATTEMPTS:
            break
        # Inside the speech nothing can be cut without moving the words: make it again. After the
        # last attempt the QC gate reports where it is.
        ctx.progress(5, f"Bunyi tidak wajar di {bad[0][0]:.1f} d, suara dibuat ulang {attempt}")
    segments, i = [], 0
    for text, ws in zip(current.segments, per_segment, strict=True):
        own = words[i : i + len(ws)]
        i += len(ws)
        segments.append(
            {
                "text": text,
                "start": own[0].start,
                "end": own[-1].end,
                "words": [{"text": w.text, "start": w.start, "end": w.end} for w in own],
            }
        )
    (ctx.dir / TIMINGS).write_text(json.dumps({"duration": duration, "segments": segments}))


def read_pcm(path) -> bytes:
    with wave.open(str(path)) as w:
        return w.readframes(w.getnframes())


def write_pcm(path, pcm: bytes) -> None:
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm)
