"""Checks on the rendered file of either kind: what the platforms accept, that nothing was cut
off, how it sounds, and the format's standard (docs/PRODUCT.md)."""

import json
from pathlib import Path

from reelcraft.core.errors import ReelcraftError
from reelcraft.media import qc as listen
from reelcraft.media.framing import SURE
from reelcraft.media.probe import VideoInfo, probe
from reelcraft.media.subtitles import HEIGHT, WIDTH
from reelcraft.pipeline.qc import Issue
from reelcraft.pipeline.steps import voice
from reelcraft.pipeline.steps.anicraft.engine import home as anicraft_home
from reelcraft.pipeline.steps.edit import TIMELINE
from reelcraft.pipeline.steps.explainer.engine import PROPS, STORYBOARD, home
from reelcraft.pipeline.steps.render import FRAMING, OUTPUT, frame_key
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope

HOOK_START = 0.5  # seconds: the hook is spoken from the first frame, after at most a breath
REEL_SECONDS = (45, 58)  # the reference channel's length
SFX_PER_SCENE = 1
# What the listening check finds that fails the render: a click or a mix off the platforms'
# loudness is a defect; a long pause or a loud SFX is a taste call the owner sees in Review
HEARD_BLOCKERS = {"click", "loudness"}


def check(project_dir: Path) -> list[Issue]:
    try:
        info = probe(project_dir / OUTPUT)
    except ReelcraftError:
        return [Issue("unreadable", "blocker", "File render tidak bisa dibaca.")]
    issues = []
    if (info.width, info.height) != (WIDTH, HEIGHT):
        issues.append(
            Issue("size", "major", f"Ukuran {info.width}x{info.height}, bukan {WIDTH}x{HEIGHT}.")
        )
    if info.duration > 90:
        issues.append(Issue("too-long", "major", f"{info.duration:.0f} detik; Reels maksimal 90."))
    if (project_dir / STORYBOARD).is_file():
        speech, more = _explainer(project_dir)
    else:
        speech, more = _reel(project_dir, info)
    issues += more
    if speech and speech[0][0] > HOOK_START:
        issues.append(
            Issue(
                "late-hook",
                "major",
                f"Narasi baru mulai di {speech[0][0]:.1f}s; hook diucapkan sejak detik 0.",
            )
        )
    if speech:
        found = listen.check(project_dir / OUTPUT, speech)
        issues += [
            Issue(check, "blocker" if check in HEARD_BLOCKERS else "major", message)
            for check, message in found
        ]
    return issues


Sound = tuple[list[tuple[float, float]], list[Issue]]


def _reel(project_dir: Path, info: VideoInfo) -> Sound:
    """Where a reel's narration is, and its own standard: length, crops, branding."""
    issues = []
    timeline = project_dir / TIMELINE
    if timeline.is_file():
        data = json.loads(timeline.read_text())
        issues += _unsure_crops(project_dir, data["clips"])
        expected = data["duration"]
        if abs(info.duration - expected) > 0.5:
            issues.append(
                Issue(
                    "cut-off",
                    "major",
                    f"Video {info.duration:.1f}s, seharusnya {expected:.1f}s.",
                )
            )
    low, high = REEL_SECONDS
    if not low <= info.duration <= high:
        issues.append(
            Issue("length", "major", f"{info.duration:.0f} detik; standar reel {low}-{high}.")
        )
    with session_scope() as s:
        brand = {key: settings.get(s, key) for key in ("watermark", "subscribe_name")}
    issues += [
        Issue(f"no-{key.split('_')[0]}", "minor", f"Branding '{key}' belum diisi di Settings.")
        for key, value in brand.items()
        if not value
    ]
    timings = project_dir / voice.TIMINGS
    segments = json.loads(timings.read_text())["segments"] if timings.is_file() else []
    return [(seg["start"], seg["end"]) for seg in segments], issues


def _explainer(project_dir: Path) -> Sound:
    """Where the engine put the narration (start, end seconds per line), no scene crowded with
    SFX and none louder than the voice; nothing known for a render from before props were kept."""
    props = project_dir / PROPS
    if not props.is_file():
        return [], []
    data = json.loads(props.read_text())
    fps = data["fps"]
    speech = [(s / fps, e / fps) for s, e in data["narrationIntervals"]]
    engine_root = anicraft_home() if data.get("engine") == "anicraft" else home()
    public = engine_root / "public"  # props name the voice clips and SFX files relative to it
    clips = [public / sc["audio"] for sc in data["scenes"] if sc.get("audio")]
    sfx = [
        (x["from"] / fps, public / x["file"], x["volume"])
        for sc in data["scenes"]
        for x in sc["sfx"]
    ]
    loud = [Issue(check, "major", message) for check, message in listen.loud_sfx(clips, sfx)]
    crowded = [
        Issue(
            "sfx-count", "major", f"Scene {i + 1} punya {len(sc['sfx'])} SFX; maks {SFX_PER_SCENE}."
        )
        for i, sc in enumerate(data["scenes"])
        if len(sc["sfx"]) > SFX_PER_SCENE
    ]
    return speech, crowded + loud


def _unsure_crops(project_dir: Path, clips: list[dict]) -> list[Issue]:
    """Clips whose smart crop the signals disagreed on (it was widened), and not yet corrected."""
    path = project_dir / FRAMING
    frames = json.loads(path.read_text()) if path.is_file() else {}
    return [
        Issue(
            "unsure-crop",
            "minor",
            f"Klip {i + 1}: posisi crop kurang yakin, dipakai bingkai lebih lebar. "
            "Atur fokus atau posisinya di Timeline bila perlu.",
            clip=i,
        )
        for i, c in enumerate(clips)
        if not c.get("position") and frames.get(frame_key(c), {}).get("confidence", 1.0) < SURE
    ]
