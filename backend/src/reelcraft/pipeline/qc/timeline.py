"""Timeline checks before rendering: continuity, cut lengths, repeats, footage quality and
whether the footage may be used."""

import json
from itertools import pairwise
from pathlib import Path

from sqlalchemy import select

from reelcraft.pipeline import matching
from reelcraft.pipeline.qc import Issue
from reelcraft.pipeline.steps.edit import TIMELINE
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Scene

FLASH, STATIC = 0.8, 6.5  # seconds: shorter reads as a glitch, longer as a still
MAX_CONTIGUOUS_SOURCE = matching.MAX_CONTIGUOUS_SOURCE  # max contiguous seconds from one source
CONTIGUOUS_GAP = matching.CONTIGUOUS_GAP  # max source gap still counted as one continuous run
MAX_SLOWMO_MAJOR = 1.15  # slower than ~0.87x starts feeling sluggish
MAX_SLOWMO_BLOCKER = 1.35  # slower than ~0.74x looks unnaturally stretched
TOLERANCE = 0.05  # more than a frame and a bit
BLEED_TOLERANCE = 0.01  # under a third of a 30fps frame; past this bleeds into another shot


def check(project_dir: Path) -> list[Issue]:
    path = project_dir / TIMELINE
    if not path.is_file():
        return [Issue("no-timeline", "blocker", "Timeline tidak ada.")]
    timeline = json.loads(path.read_text())
    clips = timeline["clips"]
    if not clips:
        return [Issue("empty", "blocker", "Timeline tanpa klip.")]
    issues = []
    if clips[0]["start"] > TOLERANCE:
        issues.append(
            Issue("late-start", "major", f"Klip pertama mulai di {clips[0]['start']:.2f}s.", clip=0)
        )
    for i, (a, b) in enumerate(pairwise(clips), 1):
        if abs(b["start"] - a["end"]) > TOLERANCE:
            issues.append(
                Issue("gap", "major", f"Celah/tumpang tindih antara klip {i} dan {i + 1}.", clip=i)
            )
        if a["scene_id"] == b["scene_id"]:
            issues.append(
                Issue("repeat", "minor", f"Klip {i + 1} mengulang scene klip {i}.", clip=i)
            )
    for i, c in enumerate(clips):
        length = c["end"] - c["start"]
        if length < FLASH:
            issues.append(Issue("flash", "major", f"Klip {i + 1} hanya {length:.2f}s.", clip=i))
        elif length > STATIC:
            issues.append(
                Issue("static", "minor", f"Klip {i + 1} {length:.1f}s; terasa diam.", clip=i)
            )
    if abs(clips[-1]["end"] - timeline["duration"]) > 0.5:
        issues.append(
            Issue(
                "length-mismatch",
                "major",
                f"Video {clips[-1]['end']:.1f}s, suara {timeline['duration']:.1f}s.",
            )
        )
    with session_scope() as s:
        found = s.execute(
            select(Scene.id, Scene.start, Scene.end, Scene.description).where(
                Scene.id.in_({c["scene_id"] for c in clips})
            )
        ).all()
    scenes = {
        scene_id: (sc_start, sc_end, (text or "").lower())
        for scene_id, sc_start, sc_end, text in found
    }
    for i, c in enumerate(clips):
        scene = scenes.get(c["scene_id"])
        if scene is None:
            issues.append(
                Issue("missing-scene", "blocker", f"Scene klip {i + 1} sudah dihapus.", clip=i)
            )
            continue
        sc_start, sc_end, desc = scene
        s_start, s_end = c.get("source_start"), c.get("source_end")
        if (
            s_start is not None
            and s_end is not None
            and (s_start < sc_start - BLEED_TOLERANCE or s_end > sc_end + BLEED_TOLERANCE)
        ):
            issues.append(
                Issue(
                    "scene-bleed",
                    "blocker",
                    f"Klip {i + 1} ({s_start:.2f}-{s_end:.2f}s) melewati batas scene "
                    f"({sc_start:.2f}-{sc_end:.2f}s).",
                    clip=i,
                )
            )
        if s_start is not None and s_end is not None:
            src_len = s_end - s_start
            clip_len = c["end"] - c["start"]
            ratio = clip_len / max(src_len, 0.001)
            if ratio > MAX_SLOWMO_MAJOR:
                issues.append(
                    Issue(
                        "slow-mo",
                        "blocker" if ratio > MAX_SLOWMO_BLOCKER else "major",
                        f"Klip {i + 1} diperlambat {ratio:.2f}x ({1 / ratio:.2f}x kecepatan); "
                        "terasa tidak natural.",
                        clip=i,
                    )
                )
        if bad := matching.low_quality_reason(desc):
            issues.append(
                Issue("low-quality", "minor", f"Klip {i + 1} terdeteksi '{bad}'.", clip=i)
            )
    issues += _contiguous_source_issues(clips)
    return issues


def _contiguous_source_issues(clips: list[dict]) -> list[Issue]:
    issues: list[Issue] = []
    run: tuple[int, int, str | None, float, float] | None = None

    def flush() -> None:
        if run is None:
            return
        start_idx, end_idx, _, src_start, src_end = run
        span = src_end - src_start
        if span > MAX_CONTIGUOUS_SOURCE:
            label = f"Klip {start_idx}" if start_idx == end_idx else f"Klip {start_idx}-{end_idx}"
            issues.append(
                Issue(
                    "contiguous-source",
                    "minor",
                    f"{label} memutar {span:.1f}s berurutan dari sumber yang sama "
                    f"(maks {MAX_CONTIGUOUS_SOURCE:.1f}s).",
                    clip=start_idx - 1,
                )
            )

    for i, c in enumerate(clips, 1):
        s_start, s_end = c.get("source_start"), c.get("source_end")
        if s_start is None or s_end is None:
            flush()
            run = None
            continue
        media_id = c.get("media_id")
        if run is not None and media_id == run[2] and 0.0 <= s_start - run[4] <= CONTIGUOUS_GAP:
            run = (run[0], i, run[2], run[3], max(run[4], s_end))
        else:
            flush()
            run = (i, i, media_id, s_start, s_end)
    flush()
    return issues
