"""Checks on the rendered file of either kind: what the platforms accept, that nothing was cut
off, and how it sounds."""

import json
from pathlib import Path

from reelcraft.core.errors import ReelcraftError
from reelcraft.media import qc as listen
from reelcraft.media.framing import SURE
from reelcraft.media.probe import probe
from reelcraft.media.subtitles import HEIGHT, WIDTH
from reelcraft.pipeline.qc import Issue
from reelcraft.pipeline.steps.edit import TIMELINE
from reelcraft.pipeline.steps.explainer.engine import PROPS
from reelcraft.pipeline.steps.render import FRAMING, OUTPUT, frame_key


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
    if info.duration > 90:
        issues.append(Issue("too-long", "major", f"{info.duration:.0f} detik; Reels maksimal 90."))
    speech, sfx = _sound(project_dir)
    if speech:
        found = listen.check(project_dir / OUTPUT, speech, sfx)
        issues += [Issue(check, "blocker", message) for check, message in found]
    return issues


def _sound(project_dir: Path) -> tuple[list[tuple[float, float]], list[float]]:
    """Where the narration is (start, end seconds per line) and where SFX start; none known for
    a project without the engine's props."""
    props = project_dir / PROPS
    if not props.is_file():
        return [], []
    data = json.loads(props.read_text())
    fps = data["fps"]
    speech = [(s / fps, e / fps) for s, e in data["narrationIntervals"]]
    return speech, [x["from"] / fps for sc in data["scenes"] for x in sc["sfx"]]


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
