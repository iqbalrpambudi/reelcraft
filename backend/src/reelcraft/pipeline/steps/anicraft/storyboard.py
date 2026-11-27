"""An agent writes (or revises) brief.md, storyboard.json, and build.py inside `engines/anicraft`
up to the approval checkpoint."""

import shutil
import subprocess
import sys
from pathlib import Path

from reelcraft.ai import agent
from reelcraft.core.errors import ReelcraftError
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.anicraft import engine
from reelcraft.pipeline.steps.anicraft.engine import (
    APPROVAL,
    DEFAULT_STYLE,
    NOTES,
    REVISION,
    STORYBOARD,
    STYLES,
)
from reelcraft.pipeline.steps.explainer.engine import run as run_process
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Project

_RULES = """You run unattended from the reelcraft dashboard: never ask questions; pick sensible
defaults and write them into brief.md. Never run `render`: the user approves the storyboard and
stills in the dashboard first. Work directly, without subagents.
Keep it quick: research facts via web search, write brief.md + storyboard.json + build.py, run
`python scripts/cli.py validate {slug}` and `python scripts/cli.py stills {slug}`, inspect the
contact sheet once, fix real defects in one round and end with `validate` + `stills`.
Save tokens: work in caveman mode. Between tool calls write nothing, or a few short words. Write
files once cleanly and fix with Edit, never rewrite whole files needlessly. End with a short
summary for the user, in Indonesian: the narration per scene, facts worth double-checking, and any
problem.
Scope: create or change files only in projects/{slug}/ (and stills via `scripts/cli.py stills`).
Never touch kit/, scripts/, other projects, or anything outside this folder."""
SKILL = "anicraft-video"


def run(ctx: StepContext) -> None:
    root, name = engine.home(), engine.slug(ctx.project_id)
    with session_scope() as s:
        project = s.get(Project, ctx.project_id)
        assert project is not None
        topic, style, extra = project.topic, project.template, project.instructions
        spec = settings.get(s, "ai_model") or ""
    if not topic:
        raise ReelcraftError("Isi topik video dulu.")
    revision = ctx.dir / REVISION
    ctx.dir.mkdir(parents=True, exist_ok=True)
    folder = root / "projects" / name
    if revision.is_file() and (folder / STORYBOARD).is_file():
        prompt = (
            f"Revise the Anicraft 2D video `{name}` (projects/{name}/) following "
            f".claude/skills/{SKILL}/SKILL.md. The user's feedback:\n\n"
            f"{revision.read_text()}\n\nChange only what the feedback asks for, then run "
            f"`python scripts/cli.py validate {name}` and "
            f"`python scripts/cli.py stills {name}`.\n\n"
            f"{_RULES.format(slug=name)}"
        )
    else:
        shutil.rmtree(folder, ignore_errors=True)
        shutil.rmtree(root / "public" / "projects" / name, ignore_errors=True)
        style_desc = STYLES.get(style, STYLES[DEFAULT_STYLE])
        prompt = (
            f"Make a 9:16 Anicraft 2D animated video with slug `{name}`: read "
            f".claude/skills/{SKILL}/SKILL.md and follow it up to the approval checkpoint "
            f"(brief.md, storyboard.json, build.py, validate, stills), then stop.\n\n"
            f"Topic / brief:\n{topic}\n\nStyle: {style} — {style_desc}\n"
            + (f"\nExtra instructions:\n{extra}\n" if extra else "")
            + f"\n{_RULES.format(slug=name)}"
        )
    (ctx.dir / APPROVAL).unlink(missing_ok=True)
    pythons = ("python", "python3", sys.executable)
    commands = [
        f"{py} scripts/cli.py {sub} {name}" for py in pythons for sub in ("validate", "stills")
    ]
    commands += [f"rtk {c}" for c in commands]
    follow = agent.Follow(spec)
    _sync_skill(root)
    before = _changes(root)
    run_process(
        ctx, agent.command(spec, prompt, root, folder, commands), root, follow, env=engine.cli_env()
    )
    _guard(root, name, before)
    (ctx.dir / NOTES).write_text(follow.result())
    if not (folder / STORYBOARD).is_file() or not (folder / "build.py").is_file():
        raise ReelcraftError(
            "Agent selesai tanpa menulis storyboard.json dan build.py. Lihat catatannya."
        )
    revision.unlink(missing_ok=True)


def _sync_skill(root: Path) -> None:
    """Keep a git-ignored copy of `.claude/skills/anicraft-video` inside the engine root."""
    source = root.parents[1] / ".claude" / "skills" / SKILL
    target = root / ".claude" / "skills" / SKILL
    if source.is_dir():
        shutil.rmtree(target, ignore_errors=True)
        shutil.copytree(source, target)
    elif not target.is_dir():
        raise ReelcraftError(f"Skill {SKILL} tidak ditemukan di {source}.")


def _changes(root: Path) -> set[str] | None:
    out = subprocess.run(
        ["git", "ls-files", "--modified", "--deleted", "--others", "--exclude-standard", "."],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
    )
    if out.returncode != 0:
        return None
    return set(out.stdout.splitlines())


def _guard(root: Path, name: str, before: set[str] | None) -> None:
    """Fail if the agent changed files outside its project or public stills folder."""
    after = _changes(root)
    if before is None or after is None:
        return
    allowed = (f"projects/{name}/", f"public/projects/{name}/")
    outside = sorted(
        f
        for f in after - before
        if not f.startswith(allowed) and "__pycache__/" not in f and not f.endswith(".pyc")
    )
    if outside:
        changed = ", ".join(outside[:10])
        raise ReelcraftError(f"Agent mengubah file di luar folder project: {changed}")
