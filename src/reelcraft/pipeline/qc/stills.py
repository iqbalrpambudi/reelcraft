"""An explainer's narration before it is voiced: the same checks as a reel's script, on the
storyboard's scenes. The agent owns the storyboard, so nothing is auto-fixed; Revise fixes it."""

import json
from pathlib import Path

from reelcraft.pipeline.qc import Issue
from reelcraft.pipeline.qc.script import narration
from reelcraft.pipeline.steps.explainer.engine import STORYBOARD


def check(project_dir: Path) -> list[Issue]:
    board = project_dir / STORYBOARD
    scenes = json.loads(board.read_text())["scenes"] if board.is_file() else []
    lines = [s.get("narration", "").strip() for s in scenes]
    if not any(lines):
        return [Issue("storyboard-empty", "blocker", "Storyboard tanpa narasi.")]
    return narration(lines, fixable=False)
