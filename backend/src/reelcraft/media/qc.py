"""Listening checks on a finished video: a stiff or noisy mix fails before anyone hears it."""

import re
import subprocess
from itertools import pairwise
from pathlib import Path

import numpy as np

from reelcraft.media.audio import FRAME, HEARD, _runs
from reelcraft.media.tools import require

RATE = 22_050
MAX_GAP = 0.6  # seconds of silence between sentences that still sounds like one narrator
LOUD = HEARD  # dBFS per 10 ms: anything above is heard (voice, SFX)
CLICK = 0.2  # a sample this loud with silence just before and after it is a click (a blip)
HUSH = -40.0  # dBFS of the 20 ms on each side of a click; inside speech it is never this quiet
LUFS, LUFS_TOLERANCE = -14.0, 1.0
SHORT_OFF = 3.0  # LU a 3 s stretch may sit off target before it is named as where the mix drifts


Finding = tuple[str, str]  # stable check id, message


def _levels(media: Path) -> tuple[np.ndarray, np.ndarray]:
    """Mono samples of an audio or video file, and its level in dBFS per FRAME."""
    pcm = subprocess.run(
        [
            *(require("ffmpeg"), "-v", "error", "-i", str(media)),
            *("-f", "s16le", "-ac", "1", "-ar", str(RATE), "-"),
        ],
        capture_output=True,
        check=True,
    ).stdout
    a = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    step = round(RATE * FRAME)
    frames = a[: len(a) // step * step].reshape(-1, step)
    return a, 20 * np.log10(np.sqrt((frames**2).mean(axis=1)) + 1e-9)


def check(video: Path, speech: list[tuple[float, float]]) -> list[Finding]:
    """Problems heard in the video: long gaps inside `speech` (start, end seconds of each scene's
    narration), clicks, loudness off target."""
    a, db = _levels(video)
    issues: list[Finding] = []

    if speech:
        lo, hi = round(speech[0][0] / FRAME), round(speech[-1][1] / FRAME)
        runs = _runs(db[lo:hi] > LOUD)
        for (_, end), (start, _) in pairwise(runs):
            if (start - end) * FRAME > MAX_GAP:
                t = (lo + end) * FRAME
                gap = f"jeda {(start - end) * FRAME:.2f} s di {t:.1f} s (maks {MAX_GAP})"
                issues.append(("long-pause", gap))

    # A click is a blip with silence on both sides: Gemini starts some takes with one. Inside speech
    # sharp edges are normal (and masked), so they aren't judged.
    ms = lambda m: round(RATE * m / 1000)  # noqa: E731
    power = np.concatenate([[0], np.cumsum(a.astype(np.float64) ** 2)])
    i = np.flatnonzero(np.abs(a) > CLICK)

    def level(start: np.ndarray, end: np.ndarray) -> np.ndarray:
        start, end = np.clip(start, 0, len(a)), np.clip(end, 0, len(a))
        mean = (power[end] - power[start]) / np.maximum(end - start, 1)
        return 10 * np.log10(mean + 1e-12)

    alone = (level(i - ms(25), i - ms(3)) < HUSH) & (level(i + ms(5), i + ms(25)) < HUSH)
    clicks = sorted({round(t / RATE, 1) for t in i[alone]})
    issues += [("click", f"klik di {t:.1f} s") for t in clicks[:5]]

    out = subprocess.run(
        [require("ffmpeg"), "-nostats", "-i", str(video), "-af", "ebur128", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=False,
    )
    found = re.findall(r"I:\s+(-?[\d.]+) LUFS", out.stderr)
    if found and abs(float(found[-1]) - LUFS) > LUFS_TOLERANCE:
        where = _drift(out.stderr)
        issues.append(("loudness", f"loudness {found[-1]} LUFS (target {LUFS}){where}"))
    return issues


def _drift(log: str) -> str:
    """Where the short-term loudness (S, over 3 s, in ebur128's log) is far from target: the
    seconds to listen to when the total is off. The first 3 s have no full window: skipped."""
    rows = [(float(t), float(v)) for t, v in re.findall(r"t:\s*([\d.]+)\s.*?S:\s*(-?[\d.]+)", log)]
    off = [(t, v) for t, v in rows if t >= 3 and v > -70 and abs(v - LUFS) > SHORT_OFF]
    spans: list[list[float]] = []
    for t, v in off:
        if spans and t - spans[-1][1] <= 1:
            spans[-1][1:] = [t, spans[-1][2] + v, spans[-1][3] + 1]
        else:
            spans.append([t, t, v, 1])
    if not spans:
        return ""
    names = [
        f"{a:.1f}-{b:.1f} s ({'terlalu keras' if total / n > LUFS else 'terlalu pelan'})"
        for a, b, total, n in spans[:3]
    ]
    return "; menyimpang di " + ", ".join(names)
