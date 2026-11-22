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
SFX_OVER = 1.0  # dB an SFX may poke above the voice's loud parts
SFX_FRAMES = 30  # 0.3 s after an SFX starts: where its attack is
CLICK = 0.2  # a sample this loud with silence just before and after it is a click (a blip)
HUSH = -40.0  # dBFS of the 20 ms on each side of a click; inside speech it is never this quiet
LUFS, LUFS_TOLERANCE = -14.0, 1.0


Finding = tuple[str, str]  # stable check id, message


def check(video: Path, speech: list[tuple[float, float]], sfx: list[float]) -> list[Finding]:
    """Problems heard in the video: long gaps inside `speech` (start, end seconds of each scene's
    narration), SFX louder than the voice at the `sfx` seconds, clicks, loudness off target."""
    pcm = subprocess.run(
        [
            *(require("ffmpeg"), "-v", "error", "-i", str(video)),
            *("-f", "s16le", "-ac", "1", "-ar", str(RATE), "-"),
        ],
        capture_output=True,
        check=True,
    ).stdout
    a = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    step = round(RATE * FRAME)
    frames = a[: len(a) // step * step].reshape(-1, step)
    db = 20 * np.log10(np.sqrt((frames**2).mean(axis=1)) + 1e-9)
    issues: list[Finding] = []

    if speech:
        lo, hi = round(speech[0][0] / FRAME), round(speech[-1][1] / FRAME)
        runs = _runs(db[lo:hi] > LOUD)
        for (_, end), (start, _) in pairwise(runs):
            if (start - end) * FRAME > MAX_GAP:
                t = (lo + end) * FRAME
                gap = f"jeda {(start - end) * FRAME:.2f} s di {t:.1f} s (maks {MAX_GAP})"
                issues.append(("long-pause", gap))
        # The voice's loud parts, measured away from the SFX so a loud one can't hide itself
        windows = [(round(t / FRAME), round(t / FRAME) + SFX_FRAMES) for t in sfx]
        alone = np.zeros(len(db), bool)
        alone[lo:hi] = db[lo:hi] > LOUD
        for i, j in windows:
            alone[i:j] = False
        voice = np.percentile(db[alone], 95) if alone.any() else 0
        for t, (i, j) in zip(sfx, windows, strict=True):
            peak = db[i:j].max(initial=-120)
            if peak > voice + SFX_OVER:
                loud = f"SFX di {t:.1f} s {peak - voice:+.1f} dB di atas suara narator"
                issues.append(("loud-sfx", loud))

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
        issues.append(("loudness", f"loudness {found[-1]} LUFS (target {LUFS})"))
    return issues
