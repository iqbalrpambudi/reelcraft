"""What waits for the owner's decision (PRODUCT.md, Tinjau): explainer stills to approve,
Autopilot videos to approve for a posting slot, and failed runs. Approving a render is what
lets Autopilot post it; rejecting one sends the note back to the step that made its content."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.pipeline import qc, runner
from reelcraft.services import explainer, publishing
from reelcraft.services.qc import IssueOut
from reelcraft.storage.db import session_scope, utcnow
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Niche, Post, Project, StepRun

Reason = Literal["stills", "post", "failed"]


class ReviewItem(BaseModel):
    project_id: str
    name: str
    kind: str
    autopilot: bool
    niche: str | None
    reason: Reason  # stills to approve, a video to approve for a slot, or a failed run
    step: str  # where to look
    detail: str | None  # the failed step's error
    issues: list[IssueOut]  # QC findings a person should judge, for a video
    since: datetime | None


def approved(session: Session, project: Project) -> bool:
    """The owner approved the current render."""
    run = session.get(StepRun, (project.id, "render"))
    finished = run.finished_at if run else None
    return bool(project.approved_at and finished and project.approved_at >= finished)


def _issues(project: Project) -> list[IssueOut]:
    folder = project_dir(project.id)
    reports = [qc.load(folder, step) for step in qc.GATES[project.kind]]
    return [
        IssueOut.model_validate(i, from_attributes=True)
        for r in reports
        if r
        for i in r.issues
        if i.severity != "blocker"  # a blocker fails the step: it shows as a failed run
    ]


def _item(session: Session, project: Project, run: StepRun, reason: Reason) -> ReviewItem:
    niche = session.get(Niche, project.niche_id) if project.niche_id else None
    return ReviewItem(
        project_id=project.id,
        name=project.name,
        kind=project.kind,
        autopilot=project.autopilot,
        niche=niche.theme if niche else None,
        reason=reason,
        step=run.step,
        detail=run.error if reason == "failed" else None,
        issues=_issues(project) if reason == "post" else [],
        since=run.finished_at,
    )


def pending(session: Session) -> list[ReviewItem]:
    """Everything waiting for a decision, oldest first."""
    items = []
    for project in session.scalars(select(Project).order_by(Project.created_at)):
        runs = runner.ensure_runs(session, project.id)
        if any(r.status in runner.BUSY for r in runs):
            continue  # still being made; nothing to decide yet
        failed = next((r for r in runs if r.status == "failed"), None)
        status = {r.step: r for r in runs}
        if failed:
            items.append(_item(session, project, failed, "failed"))
        elif project.kind in ("explainer", "anicraft") and not project.autopilot:
            stills, voice = status["stills"], status["voice"]
            if stills.status == "done" and voice.status == "pending":
                items.append(_item(session, project, stills, "stills"))
        if (
            not failed
            and project.autopilot
            and publishing.rendered(session, project.id)
            and not approved(session, project)
            and not session.scalar(select(Post.id).where(Post.project_id == project.id).limit(1))
        ):
            items.append(_item(session, project, status["render"], "post"))
    return sorted(items, key=lambda i: i.since or utcnow())


def _project(session: Session, project_id: str) -> Project:
    project = session.get(Project, project_id)
    if not project:
        raise NotFound(f"Project {project_id} tidak ditemukan")
    return project


def approve(session: Session, project_id: str) -> None:
    """The current render may go out: Autopilot gives it the next free slot."""
    project = _project(session, project_id)
    runner.ensure_idle(session, project_id)
    if not publishing.rendered(session, project_id):
        raise ReelcraftError("Render video dulu sebelum disetujui")
    project.approved_at = utcnow()
    session.flush()


def reject(project_id: str, note: str) -> None:
    """Make the video again with the note: an explainer's agent revises its storyboard, a
    reel's script gets the note as an instruction. The run goes on as far as it may."""
    note = note.strip()
    if not note:
        raise ReelcraftError("Tulis apa yang perlu diperbaiki")
    with session_scope() as s:
        project = _project(s, project_id)
        runner.ensure_idle(s, project_id)
        project.approved_at = None
        kind = project.kind
        if kind == "reel":  # the note stays in the brief, so later reruns keep it too
            project.instructions = "\n".join(filter(None, [project.instructions, note]))
    if kind in ("explainer", "anicraft"):
        explainer.revise(project_id, note)
    else:
        runner.claim(project_id, "script", None, queue=True)
