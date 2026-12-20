#!/usr/bin/env python3
"""Branch and version flow for the local phase.

    flow.py start <type> <name>   new <type>/<name> branch from main
    flow.py ship [-m MSG] [--major]   lint + test, squash merge into main, bump version, tag

Version MAJOR.MINOR.PATCH in backend/src/reelcraft/__init__.py: MAJOR is a release (--major,
never automatic), MINOR goes up for every `feat` merged, PATCH for every other merge.
"""

import argparse
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INIT = ROOT / "backend/src/reelcraft/__init__.py"
MANIFEST = ROOT / ".release-please-manifest.json"
TYPES = (
    "feat",
    "fix",
    "perf",
    "refactor",
    "docs",
    "test",
    "chore",
    "ci",
    "build",
    "style",
)
MESSAGE = re.compile(rf"^({'|'.join(TYPES)})(\([^)]+\))?!?: \S")
VERSION = re.compile(r'__version__ = "(\d+)\.(\d+)\.(\d+)"')


def bump(version: str, kind: str, major: bool = False) -> str:
    x, y, z = (int(n) for n in version.split("."))
    if major:
        return f"{x + 1}.0.0"
    return f"{x}.{y + 1}.0" if kind == "feat" else f"{x}.{y}.{z + 1}"


def git(*args: str, check: bool = True) -> str:
    out = subprocess.run(
        ["git", *args], cwd=ROOT, check=False, capture_output=True, text=True
    )
    if check and out.returncode:
        sys.exit(f"git {' '.join(args)}: {(out.stderr or out.stdout).strip()}")
    return out.stdout.strip()


def make(target: str) -> None:
    if subprocess.run(["make", target], check=False, cwd=ROOT).returncode:
        sys.exit(f"make {target} failed: fix it, then ship again.")


def start(kind: str, name: str) -> None:
    if kind not in TYPES or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", name):
        sys.exit(f"type is one of {', '.join(TYPES)}; name is short kebab-case")
    git("switch", "main")
    git("switch", "-c", f"{kind}/{name}")
    print(f"on {kind}/{name}: work and commit freely, then `make ship`")


def ship(message: str | None, major: bool) -> None:
    branch = git("branch", "--show-current")
    if branch == "main":
        sys.exit("on main: switch to the branch you want to ship")
    if git("status", "--porcelain"):
        sys.exit("uncommitted changes: commit them first")
    message = message or git("log", "-1", "--format=%s")
    if not MESSAGE.match(message):
        sys.exit(
            f"not a Conventional Commit: {message!r}\nuse: make ship m='feat(scope): summary'"
        )
    make("lint")
    make("test")
    git("switch", "main")
    git("merge", "--squash", branch)
    if not git("diff", "--cached", "--name-only"):
        git("switch", branch)
        sys.exit("nothing to merge: the branch has no changes against main")
    old = VERSION.search(INIT.read_text())
    if not old:
        sys.exit(f"no __version__ in {INIT}")
    old = ".".join(old.groups())
    new = bump(old, message.split("(")[0].split(":")[0].rstrip("!"), major)
    INIT.write_text(VERSION.sub(f'__version__ = "{new}"', INIT.read_text()))
    MANIFEST.write_text(MANIFEST.read_text().replace(f'"{old}"', f'"{new}"'))
    git("add", "-A")
    git("commit", "-m", message)
    git("tag", f"v{new}")
    git("branch", "-D", branch)
    print(f"{branch} -> main as v{new} ({old} before)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("start")
    s.add_argument("type")
    s.add_argument("name")
    h = sub.add_parser("ship")
    h.add_argument("-m", "--message")
    h.add_argument("--major", action="store_true")
    a = ap.parse_args()
    start(a.type, a.name) if a.cmd == "start" else ship(a.message, a.major)
