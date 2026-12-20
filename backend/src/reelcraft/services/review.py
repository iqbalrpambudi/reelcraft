"""What waits for the owner's decision (PRODUCT.md, Tinjau): rendered videos to approve for
download, and failed runs. Rejecting one sends the note back to the script."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.pipeline import qc, runner
from reelcraft.pipeline.steps.render import OUTPUT
from reelcraft.services.qc import IssueOut
from reelcraft.storage.db import session_scope, utcnow
from reelcraft.storage.files import project_dir, project_file
from reelcraft.storage.models import Project, StepRun

Reason = Literal["post", "failed"]


class ReviewItem(BaseModel):
    project_id: str
    name: str
    reason: Reason  # a video to approve, or a failed run
    step: str  # where to look
    detail: str | None  # the failed step's error
    issues: list[IssueOut]  # QC findings a person should judge, for a video
    since: datetime | None


def rendered(session: Session, project_id: str) -> bool:
    run = session.get(StepRun, (project_id, "render"))
    return bool(run and run.status == "done" and project_file(project_id, OUTPUT))


def approved(session: Session, project: Project) -> bool:
    """The owner approved the current render."""
    run = session.get(StepRun, (project.id, "render"))
    finished = run.finished_at if run else None
    return bool(project.approved_at and finished and project.approved_at >= finished)


def _issues(project: Project) -> list[IssueOut]:
    folder = project_dir(project.id)
    reports = [qc.load(folder, step) for step in qc.GATES]
    return [
        IssueOut.model_validate(i, from_attributes=True)
        for r in reports
        if r
        for i in r.issues
        if i.severity != "blocker"  # a blocker fails the step: it shows as a failed run
    ]


def _item(session: Session, project: Project, run: StepRun, reason: Reason) -> ReviewItem:
    return ReviewItem(
        project_id=project.id,
        name=project.name,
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
        if not failed and rendered(session, project.id) and not approved(session, project):
            items.append(_item(session, project, status["render"], "post"))
    return sorted(items, key=lambda i: i.since or utcnow())


def _project(session: Session, project_id: str) -> Project:
    project = session.get(Project, project_id)
    if not project:
        raise NotFound(f"Project {project_id} tidak ditemukan")
    return project


def approve(session: Session, project_id: str) -> None:
    """The current render is good: it leaves the review list, ready to download."""
    project = _project(session, project_id)
    runner.ensure_idle(session, project_id)
    if not rendered(session, project_id):
        raise ReelcraftError("Render video dulu sebelum disetujui")
    project.approved_at = utcnow()
    session.flush()


def reject(project_id: str, note: str) -> None:
    """Make the video again: the note becomes an instruction for its script."""
    note = note.strip()
    if not note:
        raise ReelcraftError("Tulis apa yang perlu diperbaiki")
    with session_scope() as s:
        project = _project(s, project_id)
        runner.ensure_idle(s, project_id)
        project.approved_at = None
        # the note stays in the brief, so later reruns keep it too
        project.instructions = "\n".join(filter(None, [project.instructions, note]))
    runner.claim(project_id, "script", None, queue=True)
