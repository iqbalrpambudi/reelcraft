import json

from pydantic import BaseModel
from sqlalchemy.orm import Session

from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.pipeline import runner
from reelcraft.pipeline.steps import explainer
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
    notes: str | None  # Claude's summary of its last run
    revision: str | None  # feedback waiting for the next storyboard run
    approved: bool


def _check(session: Session, project_id: str) -> None:
    project = session.get(Project, project_id)
    if not project:
        raise NotFound(f"Project {project_id} tidak ditemukan")
    if project.kind != "explainer":
        raise ReelcraftError("Project ini bukan explainer")


def get(session: Session, project_id: str) -> ExplainerOut:
    _check(session, project_id)
    root = project_dir(project_id)
    board, stills = root / explainer.STORYBOARD, root / explainer.STILLS
    scenes = json.loads(board.read_text())["scenes"] if board.is_file() else []
    files = sorted(stills.glob("*.png")) if stills.is_dir() else []
    files.sort(key=lambda f: f.name != "contact-sheet.png")  # stable: keeps scene order
    approval = root / explainer.APPROVAL
    notes, revision = root / explainer.NOTES, root / explainer.REVISION
    return ExplainerOut(
        slug=explainer.slug(project_id),
        scenes=[SceneText(id=s["id"], narration=s.get("narration", "")) for s in scenes],
        stills=[f"{explainer.STILLS}/{f.name}" for f in files],
        notes=notes.read_text() if notes.is_file() else None,
        revision=revision.read_text() if revision.is_file() else None,
        approved=board.is_file()
        and approval.is_file()
        and approval.read_text() == explainer.digest(board),
    )


def revise(project_id: str, note: str) -> None:
    """Queue Claude to change the storyboard as the note asks, then fresh stills."""
    note = note.strip()
    if not note:
        raise ReelcraftError("Tulis apa yang perlu diubah")
    with session_scope() as s:
        _check(s, project_id)
        runner.ensure_idle(s, project_id)
    root = project_dir(project_id)
    root.mkdir(parents=True, exist_ok=True)
    (root / explainer.REVISION).write_text(note)
    runner.claim(project_id, "storyboard", "stills", queue=True)


def approve(project_id: str) -> None:
    """Approve the storyboard the stills show and queue voice (paid) and render."""
    with session_scope() as s:
        _check(s, project_id)
        runs = {r.step: r.status for r in runner.ensure_idle(s, project_id)}
    board = project_dir(project_id) / explainer.STORYBOARD
    if runs["stills"] != "done" or not board.is_file():
        raise ReelcraftError("Buat storyboard dan stills dulu")
    (board.parent / explainer.APPROVAL).write_text(explainer.digest(board))
    runner.claim(project_id, "voice", "render", queue=True)
