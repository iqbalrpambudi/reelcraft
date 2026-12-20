"""Narration audio checks: length for the platforms and timings Edit and subtitles rely on."""

import json
from pathlib import Path

from reelcraft.ai.tts import RATE
from reelcraft.media.audio import anomalies
from reelcraft.pipeline.qc import Issue
from reelcraft.pipeline.steps.voice import AUDIO, TIMINGS, read_pcm


def check(project_dir: Path) -> list[Issue]:
    path = project_dir / TIMINGS
    if not path.is_file():
        return [Issue("no-voice", "blocker", "Timing suara tidak ada.")]
    timings = json.loads(path.read_text())
    duration = timings["duration"]
    issues = []
    if duration > 90:
        issues.append(
            Issue("too-long", "major", f"Suara {duration:.0f} detik; Reels Facebook maksimal 90.")
        )
    audio = project_dir / AUDIO
    for start, end in anomalies(read_pcm(audio), RATE) if audio.is_file() else []:
        # The segment being spoken there; None when it is after the last word
        seg = next((i for i, g in enumerate(timings["segments"]) if start < g["end"]), None)
        where = f"segmen {seg + 1}" if seg is not None else "setelah kata terakhir"
        issues.append(
            Issue(
                "clipping",
                "blocker",
                f"Bunyi keras tidak wajar di {start:.2f}-{end:.2f} d ({where}); ulangi step voice.",
                segment=seg,
            )
        )
    for i, seg in enumerate(timings["segments"]):
        if seg["end"] <= seg["start"] or not seg.get("words"):
            issues.append(
                Issue(
                    "unaligned",
                    "major",
                    f"Segmen {i + 1} tidak tertangkap di audio; subtitle-nya akan meleset.",
                    segment=i,
                )
            )
    return issues
