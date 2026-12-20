"""Post-processing presets for transformative polish: subtle Ken Burns motion,
color grading with fine grain/vignette, and deterministic clip transitions."""

import hashlib
from dataclasses import dataclass

from reelcraft.core.errors import ReelcraftError

MOTION_MODES = ("zoom_in", "zoom_out", "pan_left", "pan_right")


@dataclass(frozen=True)
class Preset:
    name: str
    zoom_delta: float
    grade_filter: str
    transition_duration: float
    transitions: tuple[str, ...]


OFF = Preset(
    "off",
    0.0,
    "curves=preset=medium_contrast,eq=saturation=1.1,unsharp=5:5:0.5:5:5:0",
    0.0,
    (),
)
SUBTLE = Preset(
    "subtle",
    0.04,
    "curves=preset=medium_contrast,eq=saturation=1.12:contrast=1.03,"
    "colorbalance=rs=0.02:bs=-0.02,unsharp=5:5:0.5:5:5:0,vignette=PI/6,noise=alls=3:allf=t+u",
    0.18,
    ("fade",),
)
CINEMATIC = Preset(
    "cinematic",
    0.06,
    "curves=preset=medium_contrast,eq=saturation=1.16:contrast=1.06,"
    "colorbalance=rs=0.03:bm=0.01:bs=-0.03,unsharp=5:5:0.5:5:5:0,"
    "vignette=PI/5,noise=alls=5:allf=t+u",
    0.22,
    ("fade", "fadeblack", "smoothleft"),
)
PRESETS: dict[str, Preset] = {p.name: p for p in (OFF, SUBTLE, CINEMATIC)}


def get(name: str) -> Preset:
    if name not in PRESETS:
        raise ReelcraftError(
            f"Post-processing '{name}' tidak dikenal. Pilihan: {', '.join(PRESETS)}"
        )
    return PRESETS[name]


def _pick_non_repeating(seed: str, tag: str, count: int, index: int) -> int:
    prev = 0
    for k in range(index + 1):
        digest = hashlib.sha1(f"{seed}:{tag}:{k}".encode()).digest()
        raw = int.from_bytes(digest[:4], "big") % count
        if k > 0 and count > 1 and raw == prev:
            raw = (raw + 1) % count
        prev = raw
    return prev


def motion_filter(
    preset: Preset,
    seed: str,
    clip_index: int,
    frames: int,
    width: int,
    height: int,
    fps: int,
) -> str | None:
    """Deterministic Ken Burns motion filter with 1.5x supersampling to avoid 1px jitter."""
    if preset.zoom_delta <= 0:
        return None
    mode = MOTION_MODES[_pick_non_repeating(seed, "motion", len(MOTION_MODES), clip_index)]
    sw = round(width * 1.5 / 2) * 2
    sh = round(height * 1.5 / 2) * 2
    denom = max(frames - 1, 1)
    p = f"min(on/{denom},1)"
    d = preset.zoom_delta
    if mode == "zoom_in":
        z, x, y = f"1+{d:.4f}*{p}", "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"
    elif mode == "zoom_out":
        z, x, y = f"1+{d:.4f}*(1-{p})", "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"
    elif mode == "pan_left":
        z, x, y = f"{1 + d:.4f}", f"(iw-iw/zoom)*(1-{p})", "ih/2-(ih/zoom/2)"
    else:
        z, x, y = f"{1 + d:.4f}", f"(iw-iw/zoom)*{p}", "ih/2-(ih/zoom/2)"
    return f"scale={sw}:{sh},zoompan=z='{z}':x='{x}':y='{y}':d=1:s={width}x{height}:fps={fps}"


def transition_name(preset: Preset, seed: str, cut_index: int) -> str | None:
    """Deterministic xfade transition name, avoiding immediate repeats when multiple exist."""
    if not preset.transitions:
        return None
    return preset.transitions[_pick_non_repeating(seed, "cut", len(preset.transitions), cut_index)]


def finish_grade(preset: Preset, preview: bool) -> str:
    """Color grading filter before subtitles; preview keeps the light base grade for speed."""
    return OFF.grade_filter if preview else preset.grade_filter
