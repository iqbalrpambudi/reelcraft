"""The anicraft-engine driver: folder resolution, style presets, and CLI execution."""

import os
import sys
from pathlib import Path

from reelcraft.core.errors import ReelcraftError
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.explainer.engine import (
    APPROVAL,
    BRIEF,
    NOTES,
    PROPS,
    REVISION,
    STILLS,
    STORYBOARD,
    Follow,
    approved,
    digest,
    say,
    slug,
)
from reelcraft.pipeline.steps.explainer.engine import (
    run as run_process,
)
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope

BUNDLED = Path(__file__).resolve().parents[5] / "anicraft-engine"
DEFAULT_STYLE = "2d-flat"
STYLES: dict[str, str] = {
    "2d-flat": "2D Flat fullscreen 9:16 editorial vector world with layered micro-animations "
    "(SKILL.md 'Style: 2d-flat')",
}

__all__ = [
    "APPROVAL",
    "BRIEF",
    "BUNDLED",
    "DEFAULT_STYLE",
    "NOTES",
    "PROPS",
    "REVISION",
    "STILLS",
    "STORYBOARD",
    "STYLES",
    "approved",
    "cli_env",
    "digest",
    "home",
    "run_cli",
    "say",
    "slug",
]


def home() -> Path:
    with session_scope() as s:
        configured = settings.get(s, "anicraft_engine_home") or os.environ.get(
            "ANICRAFT_ENGINE_HOME"
        )
    path = Path(configured).expanduser() if configured else BUNDLED
    cli_script = path / "scripts" / "cli.py"
    if not cli_script.is_file():
        raise ReelcraftError(
            "Folder anicraft-engine belum diatur. Isi 'anicraft-engine folder' di Settings."
        )
    return path


def cli_env() -> dict[str, str]:
    """Environment for anicraft-engine subprocesses, forwarding `anicraft_command` if set."""
    env = os.environ.copy()
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    with session_scope() as s:
        cmd = settings.get(s, "anicraft_command")
    if cmd:
        env["ANICRAFT_COMMAND"] = cmd
    return env


def run_cli(ctx: StepContext, *args: str, follow: Follow) -> None:
    run_process(
        ctx,
        [sys.executable, "scripts/cli.py", *args],
        home(),
        follow,
        env=cli_env(),
    )
