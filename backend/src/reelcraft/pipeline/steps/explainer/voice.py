"""The narration as one Gemini take, cut per scene in the pauses: one narrator's flow instead of
a fresh intonation every sentence (ADR 0011). Only for the storyboard the user approved, or for
an Autopilot video."""

import hashlib
import json
import re
import shutil
import wave
from difflib import SequenceMatcher
from itertools import pairwise
from pathlib import Path

from reelcraft.ai.models import retrying
from reelcraft.ai.tts import synthesize
from reelcraft.core.errors import ReelcraftError
from reelcraft.media.audio import quietest, split
from reelcraft.media.transcribe import Word, align, norm, transcribe
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.explainer import engine
from reelcraft.pipeline.steps.explainer.engine import APPROVAL, STORYBOARD
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Project

# No style line before the text: Gemini TTS read it aloud. One take is what keeps the intonation.
MIN_HEARD = 0.6  # share of each scene's words Whisper must hear back (numbers aside)
# Whisper writes spoken numbers as digits, so number words never match the script
_NUMBER_WORDS = re.compile(
    r"^(se|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|belas|puluh|"
    r"ratus|ribu|juta|miliar|seratus|seribu|\d+)$"
)


def run(ctx: StepContext) -> None:
    synthesize_for(ctx, engine.home(), engine.slug(ctx.project_id))


def synthesize_for(ctx: StepContext, root: Path, name: str) -> None:
    """Synthesize one Gemini take for `root/projects/<name>/storyboard.json`, align words with
    Whisper, split per scene, and write `root/public/projects/<name>/timing.json`."""
    current = root / "projects" / name / STORYBOARD
    with session_scope() as s:
        project = s.get(Project, ctx.project_id)
        autopilot = bool(project and project.autopilot)
        whisper = settings.get(s, "whisper_model") or "small"
        spec = (settings.get(s, "tts_model"), settings.get(s, "tts_voice"))
    if not (engine.approved(ctx.dir / APPROVAL, current) or autopilot):
        raise ReelcraftError("Storyboard belum disetujui. Cek stills lalu klik Approve.")
    scenes = [(sc["id"], sc["narration"]) for sc in json.loads(current.read_text())["scenes"]]
    public = root / "public" / "projects" / name
    timing_file, audio = public / "timing.json", public / "audio"
    key = hashlib.sha256(json.dumps([scenes, spec]).encode()).hexdigest()
    old = json.loads(timing_file.read_text()) if timing_file.is_file() else {}
    if old.get("hash") == key and all(
        (root / "public" / t["file"]).is_file() for t in old["scenes"].values()
    ):
        return  # same narration and voice: nothing to pay for again

    ctx.progress(5, "Membuat suara (Gemini, satu take)…")
    wav = ctx.dir / "voice.wav"
    texts = [text for _, text in scenes]
    wav.write_bytes(retrying(lambda: synthesize("\n\n".join(texts))))
    with wave.open(str(wav)) as w:
        rate, pcm = w.getframerate(), w.readframes(w.getnframes())
    duration = len(pcm) / 2 / rate

    ctx.progress(40, "Timestamp per kata")
    heard = transcribe(wav, whisper, lambda pct: ctx.progress(40 + pct // 2, "Timestamp per kata"))
    per_scene = [text.split() for text in texts]
    script = [w for ws in per_scene for w in ws]
    firsts = [sum(map(len, per_scene[:i])) for i in range(len(per_scene))]
    _check_heard(script, heard, firsts)
    words = align(script, heard, duration)
    # Cut in the silence before each scene's first word
    cuts = [quietest(pcm, rate, (words[f - 1].end + words[f].start) / 2) for f in firsts[1:]]
    starts = [0.0, *cuts]
    shutil.rmtree(audio, ignore_errors=True)
    audio.mkdir(parents=True)
    clips: dict[str, object] = {}
    for (scene_id, text), piece, start, first, ws in zip(
        scenes, split(pcm, rate, cuts), starts, firsts, per_scene, strict=True
    ):
        file = audio / f"{scene_id}-{key[:8]}.wav"
        with wave.open(str(file), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes(piece)
        own = words[first : first + len(ws)]
        clips[scene_id] = {
            **{"text": text, "hash": key, "file": f"projects/{name}/audio/{file.name}"},
            "duration": len(piece) / 2 / rate,
            "words": [
                {"text": w.text, "start": w.start - start, "end": w.end - start} for w in own
            ],
        }
    timing_file.write_text(json.dumps({"gapless": True, "hash": key, "scenes": clips}))


def _check_heard(script: list[str], heard: list[Word], firsts: list[int]) -> None:
    """Every scene must be heard: a skipped or garbled sentence fails the take."""
    said = [norm(w) for w in script]
    match = SequenceMatcher(None, said, [norm(h.text) for h in heard], autojunk=False)
    hit = {a + k for a, _, n in match.get_matching_blocks() for k in range(n)}
    scenes = [("", 0, len(script))] + [
        (f" scene {i}", start, end)
        for i, (start, end) in enumerate(pairwise([*firsts, len(script)]), 1)
    ]
    for where, start, end in scenes:
        counted = [j for j in range(start, end) if not _NUMBER_WORDS.match(said[j])]
        # A few words can't judge a scene ("relnya" heard as "realnya", "kilometer" as "km")
        if len(counted) < 4:
            continue
        share = sum(j in hit for j in counted) / len(counted)
        if share < MIN_HEARD:
            raise ReelcraftError(
                f"Suara{where} tidak sesuai naskah ({share:.0%} kata terdengar). "
                "Jalankan Voice lagi."
            )
