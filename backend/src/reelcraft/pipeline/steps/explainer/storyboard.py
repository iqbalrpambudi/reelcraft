"""An agent writes (or revises, given feedback) brief + storyboard from the project's topic and
checks its stills, following the engine's workflow up to the approval checkpoint."""

import shutil
import subprocess
from pathlib import Path

from reelcraft.ai import agent
from reelcraft.core.errors import ReelcraftError
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.explainer import engine
from reelcraft.pipeline.steps.explainer.engine import APPROVAL, NOTES, REVISION, STORYBOARD
from reelcraft.pipeline.themes import theme_of
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Project

_RULES = """You run unattended from the reelcraft dashboard: never ask questions; pick sensible
defaults and write them into brief.md. Never run `pnpm render`: the user approves the storyboard
in the dashboard first. Work directly, without subagents.
Keep it quick: run `pnpm geo` / `pnpm map` once with every country, place, route or point the
story needs (again only if it failed); render stills once, read the contact sheet once, fix
real defects in one round and end with `pnpm validate`. The dashboard renders fresh stills
after you and the user asks for more with a revision.
Save tokens: work in caveman mode. Between tool calls write nothing, or a few short words ("Read
catalog. Write storyboard."); no plans, no recaps, no explaining what you will do. Write
storyboard.json once with Write and fix it with Edit, never rewrite the whole file. Code, JSON
and the final summary stay normal. End with a short summary for the user, in Indonesian: the
narration per scene, facts worth double-checking, and any problem.
Scope: create or change files only in projects/{slug}/. Never touch src/, scripts/, other
projects, or anything outside this folder. A scene the catalog can't draw is yours to write in
projects/{slug}/scenes/ (the `custom` element); if the engine itself seems to need new code, say
so in the summary instead."""
SKILL = "explainer-video"
# Files the engine's own commands may add: flags downloaded by `pnpm geo`
_ENGINE_WRITES = ("public/assets/flags/",)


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
            f"Revise the explainer video `{name}` (projects/{name}/) following "
            f".claude/skills/explainer-video/SKILL.md. The user's feedback:\n\n"
            f"{revision.read_text()}\n\nChange only what the feedback asks for, then run "
            f"`pnpm validate {name}`; look at stills only if the feedback is about how "
            f"something looks.\n\n"
            f"{_RULES.format(slug=name)}"
        )
    else:
        # A fresh storyboard: drop what an earlier run for this project left in the engine
        shutil.rmtree(folder, ignore_errors=True)
        shutil.rmtree(root / "public" / "projects" / name, ignore_errors=True)
        prompt = (
            f"Make a 9:16 explainer video with slug `{name}`: read "
            f".claude/skills/explainer-video/SKILL.md and follow it up to the approval "
            f"checkpoint (intake, research, script, data, storyboard, verify), then stop.\n\n"
            f"Topic / brief:\n{topic}\n\nStyle: {theme_of(style).prompt}\n"
            + (f"\nExtra instructions:\n{extra}\n" if extra else "")
            + f"\n{_RULES.format(slug=name)}"
        )
    (ctx.dir / APPROVAL).unlink(missing_ok=True)
    # The workflow up to the checkpoint, for this slug only; nothing that spends credits
    commands = [f"pnpm {c} {name}" for c in ("validate", "props", "stills", "geo", "map")]
    commands += [f"rtk {c}" for c in commands]  # the rtk proxy of the user's setup, same commands
    follow = agent.Follow(spec)
    _sync_skill(root)
    before = _changes(root)
    engine.run(ctx, agent.command(spec, prompt, root, folder, commands), root, follow)
    _guard(root, name, before)
    (ctx.dir / NOTES).write_text(follow.result())
    if not (folder / STORYBOARD).is_file():
        raise ReelcraftError("Agent selesai tanpa menulis storyboard. Lihat catatannya.")
    revision.unlink(missing_ok=True)


def _sync_skill(root: Path) -> None:
    """The skill lives at the repo root, but an agent may only read its workspace (the engine
    folder, and Antigravity can't leave it): keep a git-ignored copy there."""
    source = root.parents[1] / ".claude" / "skills" / SKILL
    target = root / ".claude" / "skills" / SKILL
    if source.is_dir():
        shutil.rmtree(target, ignore_errors=True)  # a reference removed at the root goes here too
        shutil.copytree(source, target)
    elif not target.is_dir():
        raise ReelcraftError(f"Skill {SKILL} tidak ditemukan di {source}.")


def _changes(root: Path) -> set[str] | None:
    """Changed or new files of the repo holding the engine, relative to the engine; None when
    it isn't in git (then there is nothing to compare against)."""
    out = subprocess.run(
        ["git", "ls-files", "--modified", "--deleted", "--others", "--exclude-standard", "."],
        cwd=root, capture_output=True, text=True, check=False,
    )  # fmt: skip
    if out.returncode != 0:
        return None
    return set(out.stdout.splitlines())


def _guard(root: Path, name: str, before: set[str] | None) -> None:
    """Fail the step if the agent changed anything outside its project folder; nothing is
    reverted, the user decides what to keep."""
    after = _changes(root)
    if before is None or after is None:
        return
    # shortcut: a file that was already dirty before the run and changed again isn't caught;
    # hash the dirty files too if that ever matters
    allowed = (f"projects/{name}/", *_ENGINE_WRITES)
    outside = sorted(f for f in after - before if not f.startswith(allowed))
    if outside:
        changed = ", ".join(outside[:10])
        raise ReelcraftError(f"Agent mengubah file di luar folder project: {changed}")
