import json

from pydantic import BaseModel
from sqlalchemy.orm import Session

from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.pipeline import runner
from reelcraft.pipeline.steps.explainer import engine
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Project


class SceneText(BaseModel):
    id: str
    narration: str


class ExplainerOut(BaseModel):
    slug: str
    scenes: list[SceneText]  # of the storyboard the stills show
    stills: list[str]  # paths under the project's files, contact sheet first
    notes: str | None  # the agent's summary of its last run
    revision: str | None  # feedback waiting for the next storyboard run
    approved: bool


def _check(session: Session, project_id: str) -> None:
    project = session.get(Project, project_id)
    if not project:
        raise NotFound(f"Project {project_id} tidak ditemukan")
    if project.kind not in ("explainer", "anicraft"):
        raise ReelcraftError("Project ini bukan explainer atau anicraft")


def get(session: Session, project_id: str) -> ExplainerOut:
    _check(session, project_id)
    root = project_dir(project_id)
    board, stills = root / engine.STORYBOARD, root / engine.STILLS
    scenes = json.loads(board.read_text())["scenes"] if board.is_file() else []
    files = sorted(stills.glob("*.png")) if stills.is_dir() else []
    files.sort(key=lambda f: f.name != "contact-sheet.png")  # stable: keeps scene order
    approval = root / engine.APPROVAL
    notes, revision = root / engine.NOTES, root / engine.REVISION
    return ExplainerOut(
        slug=engine.slug(project_id),
        scenes=[SceneText(id=s["id"], narration=s.get("narration", "")) for s in scenes],
        stills=[f"{engine.STILLS}/{f.name}" for f in files],
        notes=notes.read_text() if notes.is_file() else None,
        revision=revision.read_text() if revision.is_file() else None,
        approved=engine.approved(approval, board),
    )


def revise(project_id: str, note: str) -> None:
    """Queue the agent to change the storyboard as the note asks; the run goes on as far as it
    may (the stills, until the new storyboard is approved; through render for Autopilot)."""
    note = note.strip()
    if not note:
        raise ReelcraftError("Tulis apa yang perlu diubah")
    with session_scope() as s:
        _check(s, project_id)
        runner.ensure_idle(s, project_id)
    root = project_dir(project_id)
    root.mkdir(parents=True, exist_ok=True)
    (root / engine.REVISION).write_text(note)
    runner.claim(project_id, "storyboard", None, queue=True)


def approve(project_id: str) -> None:
    """Approve the storyboard the stills show and queue voice and render."""
    with session_scope() as s:
        _check(s, project_id)
        runs = {r.step: r.status for r in runner.ensure_idle(s, project_id)}
    board = project_dir(project_id) / engine.STORYBOARD
    if runs["stills"] != "done" or not board.is_file():
        raise ReelcraftError("Buat storyboard dan stills dulu")
    (board.parent / engine.APPROVAL).write_text(engine.digest(board))
    runner.claim(project_id, "voice", "render", queue=True)
