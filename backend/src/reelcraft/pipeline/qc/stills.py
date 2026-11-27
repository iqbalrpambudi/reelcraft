"""An explainer's narration before it is voiced: the same checks as a reel's script, on the
storyboard's scenes. The agent owns the storyboard, so nothing is auto-fixed; Revise fixes it."""

import json
from pathlib import Path

from reelcraft.pipeline.qc import Issue
from reelcraft.pipeline.qc.script import narration
from reelcraft.pipeline.steps.explainer.engine import BRIEF, STORYBOARD


def check(project_dir: Path) -> list[Issue]:
    board = project_dir / STORYBOARD
    scenes = json.loads(board.read_text())["scenes"] if board.is_file() else []
    lines = [s.get("narration", "").strip() for s in scenes]
    if not any(lines):
        return [Issue("storyboard-empty", "blocker", "Storyboard tanpa narasi.")]
    issues = narration(lines, fixable=False)
    brief = project_dir / BRIEF
    # Facts, numbers and names come from sources the agent opened and links in the brief
    if not (brief.is_file() and "http" in brief.read_text()):
        issues.append(Issue("no-sources", "major", "Brief tanpa tautan sumber untuk faktanya."))
    return issues
