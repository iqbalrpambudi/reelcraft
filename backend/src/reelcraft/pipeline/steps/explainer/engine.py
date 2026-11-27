"""The Remotion engine (engines/remotion, Node) that explainer steps drive: where it is, the
files a project keeps, and running its commands with progress and cancel."""

import hashlib
import os
import signal
import subprocess
import threading
from collections.abc import Callable
from pathlib import Path

from reelcraft.core.errors import ReelcraftError
from reelcraft.pipeline.context import Cancelled, StepContext
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope

# Copied into the project dir for the dashboard, or written there
STORYBOARD, BRIEF, STILLS = "storyboard.json", "brief.md", "stills"
NOTES = "notes.md"  # the agent's summary of its last storyboard run
REVISION = "revision.txt"  # feedback waiting for the next storyboard run
APPROVAL = "approved.txt"  # hash of the storyboard the user approved before voice + render
PROPS = "props.json"  # the render's timing: where narration and SFX are, for QC

WATCH_SECONDS = 2.0
# The engine ships in this repo; an installed wheel has no copy and needs the setting
BUNDLED = Path(__file__).resolve().parents[6] / "engines" / "remotion"

# Style key → what the agent is told; SKILL.md has a section per style. The engine's papercut
# presets aren't offered for now
STYLES: dict[str, str] = {
    "auto": "pick whichever of geo-map, globe, dark-mystery and mini-city fits the topic "
    "(SKILL.md '0. Intake')",
    "dark-mystery": "preset dark-mystery (dark 2D riddle; SKILL.md 'Dark-mystery style')",
    "mini-city": "preset mini-city (3D city from OpenStreetMap; SKILL.md 'Mini-city style')",
    "geo-map": "preset geo-map, element world-map (flat satellite map with flags; "
    "SKILL.md 'Geo-map style')",
    "globe": "preset geo-map, element globe-map (3D globe; SKILL.md 'Globe-map style')",
}

Follow = Callable[[str], tuple[int, str] | None]  # output line → progress to report, if any


def home() -> Path:
    with session_scope() as s:
        configured = settings.get(s, "remotion_home") or os.environ.get("REMOTION_HOME")
    path = Path(configured).expanduser() if configured else BUNDLED
    package = path / "package.json"
    if not package.is_file() or '"reelcraft-remotion"' not in package.read_text():
        raise ReelcraftError(
            "Folder engine Remotion belum diatur. Isi 'Remotion folder' di Settings."
        )
    return path


def slug(project_id: str) -> str:
    """The project's folder name in the engine (projects/<slug>/, public/projects/<slug>/)."""
    return f"rc-{project_id[:8]}"


def digest(file: Path) -> str:
    return hashlib.sha256(file.read_bytes()).hexdigest()


def approved(approval: Path, board: Path) -> bool:
    """The user approved exactly this storyboard."""
    return approval.is_file() and board.is_file() and approval.read_text() == digest(board)


def say(percent: int, message: str) -> Follow:
    return lambda line: (percent, message)


def run(
    ctx: StepContext,
    command: list[str],
    cwd: Path,
    follow: Follow,
    env: dict[str, str] | None = None,
) -> None:
    """Run a command, reading its output line by line. A watcher reports progress every few
    seconds even while the command is silent, and kills it on a cancel from the dashboard."""
    proc = subprocess.Popen(
        command,
        cwd=cwd,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        start_new_session=True,  # its own process group: pnpm and the agents spawn children
    )
    assert proc.stdout is not None
    last = follow("")  # what to report before the first line
    cancelled, done = threading.Event(), threading.Event()

    def watch() -> None:
        while not done.wait(WATCH_SECONDS):
            try:
                if last:
                    ctx.progress(*last)
            except Cancelled:
                cancelled.set()
                os.killpg(proc.pid, signal.SIGTERM)
                return

    watcher = threading.Thread(target=watch, daemon=True)
    watcher.start()
    tail: list[str] = []
    try:
        for line in proc.stdout:
            tail = [*tail[-29:], line.rstrip()]
            last = follow(line) or last
    except BaseException:
        os.killpg(proc.pid, signal.SIGTERM)
        raise
    finally:
        code = proc.wait()
        done.set()
        watcher.join()
    if cancelled.is_set():
        raise Cancelled
    if code != 0:
        output = "\n".join(line for line in tail if not line.startswith("{"))
        name = " ".join(a for a in [Path(command[0]).name, *command[1:4]] if len(a) < 40)
        raise ReelcraftError(f"`{name}` gagal:\n{output}"[:2000])
