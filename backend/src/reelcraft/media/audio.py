"""Clean-up of raw narration: TTS pauses as long as a paragraph break and bursts of noise before
the first and after the last word, all heard in Gemini TTS output."""

from itertools import pairwise

import numpy as np

FRAME = 0.01  # seconds per loudness frame
# dBFS per frame a listener hears (speech sits near -20, TTS silence near -70); breaths and tails
# below it are pause. The listening check (media/qc) uses the same line, so a pause trimmed here
# is a pause it measures
HEARD = -40.0
MAX_PAUSE = 0.35  # longest pause kept, between sentences and segments alike
EDGE = 0.15  # silence kept before the first and after the last word
BURST = 0.5  # a last sound this short that clips, after a pause, is noise not speech
TAIL = 0.04  # sound kept after the last word's end: its decay, no more
CLIP = 0.95  # a frame peaking above this is not speech (see anomalies)
BLIP = 0.05  # a first sound this short, before a pause, is noise: no syllable is that short


def tidy(pcm: bytes, rate: int) -> bytes:
    """16-bit mono PCM with pauses capped at MAX_PAUSE and noise bursts at either end cut off."""
    a = np.frombuffer(pcm, np.int16)
    step = round(rate * FRAME)
    frames = a[: len(a) // step * step].astype(np.float32).reshape(-1, step) / 32768
    loud = 20 * np.log10(np.sqrt((frames**2).mean(axis=1)) + 1e-9) > HEARD
    runs = _runs(loud)
    if not runs:
        return pcm  # nothing heard: leave it for the caller to judge
    start, end = runs[-1]
    if len(runs) > 1 and (end - start) * FRAME < BURST and np.abs(frames[start:end]).max() > 0.98:
        runs.pop()
    if len(runs) > 1 and (runs[0][1] - runs[0][0]) * FRAME <= BLIP:
        runs.pop(0)  # Gemini sometimes starts with a millisecond of full-scale spikes: a click
    half, edge = round(MAX_PAUSE / FRAME / 2), round(EDGE / FRAME)
    # Frame ranges to keep: the sounds, the edges, and at most MAX_PAUSE of each gap
    keep = [(max(runs[0][0] - edge, 0), runs[0][0])]
    for (_, prev), (nxt, _) in pairwise(runs):
        short = nxt - prev <= 2 * half
        keep += [(prev, nxt)] if short else [(prev, prev + half), (nxt - half, nxt)]
    keep += [(s, e) for s, e in runs]
    keep.append((runs[-1][1], min(runs[-1][1] + edge, len(loud))))
    out = np.concatenate([a[s * step : e * step] for s, e in sorted(keep)])
    fade = min(len(out), round(rate * 0.02))  # the cuts land in silence; this only guards them
    out[:fade] = (out[:fade] * np.linspace(0, 1, fade)).astype(np.int16)
    out[-fade:] = (out[-fade:] * np.linspace(1, 0, fade)).astype(np.int16)
    return out.tobytes()


def end_at(pcm: bytes, rate: int, last_word_end: float) -> bytes:
    """`pcm` cut TAIL after the last spoken word, sooner at the first sample louder than the
    narration itself. Gemini TTS ends in a full-scale burst that `tidy` cannot always tell from
    the last word; the aligned timing can, since nothing is spoken after it."""
    a = np.frombuffer(pcm, np.int16)
    end = min(round(last_word_end * rate), len(a))
    stop = min(end + round(TAIL * rate), len(a))
    if end:
        speech = np.abs(a[:end].astype(np.int32)).max()
        over = np.flatnonzero(np.abs(a[end:stop].astype(np.int32)) > speech)
        if over.size:
            stop = end + int(over[0])
    out = a[:stop].copy()
    fade = min(len(out), round(rate * 0.02))
    if fade:
        out[-fade:] = (out[-fade:] * np.linspace(1, 0, fade)).astype(np.int16)
    return out.tobytes()


def anomalies(pcm: bytes, rate: int) -> list[tuple[float, float]]:
    """(start, end) seconds where the sound clips: Gemini TTS bursts of noise, which this narration
    never has (speech peaks near 0.8). Gaps under 0.1 s don't split one, as in `_runs`."""
    a = np.abs(np.frombuffer(pcm, np.int16)).astype(np.float32) / 32768
    step = round(rate * FRAME)
    clip = a[: len(a) // step * step].reshape(-1, step).max(axis=1) > CLIP
    return [(s * FRAME, e * FRAME) for s, e in _runs(clip)]


def _runs(loud: np.ndarray) -> list[tuple[int, int]]:
    """(start, end) frame ranges where `loud` is True; dips under 0.1 s don't split a sound."""
    edges = np.flatnonzero(np.diff(np.concatenate([[0], loud.astype(np.int8), [0]])))
    runs: list[tuple[int, int]] = []
    for start, end in zip(edges[::2].tolist(), edges[1::2].tolist(), strict=True):
        if runs and start - runs[-1][1] < round(0.1 / FRAME):
            runs[-1] = (runs[-1][0], end)
        else:
            runs.append((start, end))
    return runs


def split(pcm: bytes, rate: int, cuts: list[float]) -> list[bytes]:
    """16-bit mono PCM cut at the given seconds; each piece fades 10 ms at both ends, so no edge
    clicks even when a cut lands on a breath."""
    a = np.frombuffer(pcm, np.int16)
    bounds = [0, *(round(c * rate) for c in cuts), len(a)]
    fade = round(rate * 0.01)
    pieces = []
    for s, e in pairwise(bounds):
        p = a[s:e].astype(np.float32)
        n = min(fade, len(p) // 2)
        p[:n] *= np.linspace(0, 1, n)
        p[len(p) - n :] *= np.linspace(1, 0, n)
        pieces.append(p.astype(np.int16).tobytes())
    return pieces


def quietest(pcm: bytes, rate: int, around: float, reach: float = 0.6) -> float:
    """The middle of the quietest stretch within `reach` seconds of `around`: where to cut a
    take when word times are only estimates (numbers Whisper writes as digits)."""
    a = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    step = round(rate * FRAME)
    lo = max(round((around - reach) / FRAME), 0)
    hi = min(round((around + reach) / FRAME), len(a) // step)
    if hi <= lo:
        return around
    frames = a[lo * step : hi * step].reshape(-1, step)
    db = 20 * np.log10(np.sqrt((frames**2).mean(axis=1)) + 1e-9)
    runs = _runs(db < HEARD)
    if runs:
        start, end = max(runs, key=lambda r: r[1] - r[0])
        return (lo + (start + end) / 2) * FRAME
    return (lo + int(db.argmin())) * FRAME
