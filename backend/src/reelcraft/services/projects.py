import shutil
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from reelcraft.ai.scripting import TEMPLATES
from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.pipeline import runner
from reelcraft.services import publishing, review
from reelcraft.storage import music
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Media, Project, Scene, StepRun

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class ProjectCreate(BaseModel):
    name: Name


class ProjectUpdate(BaseModel):
    """Only the fields sent change; null clears topic or instructions."""

    name: Name | None = None
    topic: str | None = None
    template: str | None = None
    instructions: str | None = None
    music: str | None = None  # mood folder name; null or blank = no music


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    topic: str | None
    template: str
    instructions: str | None
    music: str | None
    created_at: datetime
    updated_at: datetime


class ProjectSummary(ProjectOut):
    """A project in the list, with where its pipeline stands."""

    step: str | None  # running or failed step, else the next to run; None when all are done
    status: str  # that step's status; "done" when step is None
    thumbnail: str | None  # first scene's, relative to the project dir
    approved: bool  # the owner approved the current render
    posted: bool  # sent to eksis (as a draft, in the queue or scheduled)


def _get(session: Session, project_id: str) -> Project:
    project = session.get(Project, project_id)
    if not project:
        raise NotFound(f"Project {project_id} tidak ditemukan")
    return project


def create(session: Session, data: ProjectCreate) -> ProjectOut:
    project = Project(name=data.name)
    session.add(project)
    session.flush()  # fills id and timestamps
    return ProjectOut.model_validate(project)


def _where(runs: dict[str, StepRun]) -> tuple[str | None, str]:
    ordered = [(s, runs[s].status if s in runs else "pending") for s in runner.STEPS]
    for wanted in (runner.BUSY, ("failed",)):
        hit = next(((s, st) for s, st in ordered if st in wanted), None)
        if hit:
            return hit
    return next(((s, st) for s, st in ordered if st != "done"), (None, "done"))


def list_all(session: Session) -> list[ProjectSummary]:
    # Two queries for the whole list, and no writes: ensure_runs would insert rows on a GET
    runs: dict[str, dict[str, StepRun]] = {}
    for run in session.scalars(select(StepRun)):
        runs.setdefault(run.project_id, {})[run.step] = run
    thumbs: dict[str, str | None] = {}
    first_scenes = (
        select(Media.project_id, Scene.thumbnail)
        .join(Scene, Scene.media_id == Media.id)
        .where(Scene.thumbnail.is_not(None))
        .order_by(Media.created_at, Scene.position)
    )
    for project_id, thumb in session.execute(first_scenes):
        thumbs.setdefault(project_id, thumb)
    out = []
    for p in session.scalars(select(Project).order_by(Project.created_at.desc())):
        step, status = _where(runs.get(p.id, {}))
        out.append(
            ProjectSummary(
                **ProjectOut.model_validate(p).model_dump(),
                step=step,
                status=status,
                thumbnail=thumbs.get(p.id),
                approved=review.approved(session, p),
                posted=publishing.sent(p.id) is not None,
            )
        )
    return out


def get(session: Session, project_id: str) -> ProjectOut:
    return ProjectOut.model_validate(_get(session, project_id))


def update(session: Session, project_id: str, data: ProjectUpdate) -> ProjectOut:
    project = _get(session, project_id)
    fields = data.model_dump(exclude_unset=True)
    for required in ("name", "template"):
        if fields.get(required, "") is None:
            del fields[required]
    if "template" in fields and fields["template"] not in TEMPLATES:
        raise ReelcraftError(f"Template tidak dikenal. Pilihan: {', '.join(TEMPLATES)}")
    for key in ("topic", "instructions", "music"):
        if key in fields:
            fields[key] = (fields[key] or "").strip() or None
    if fields.get("music") and fields["music"] not in music.moods():
        raise ReelcraftError(
            f"Musik '{fields['music']}' tidak ada. Taruh lagu di {music.music_dir()}/<mood>/"
        )
    changed = {k for k, v in fields.items() if getattr(project, k) != v}
    if changed & {"topic", "template", "instructions"}:
        # the old script no longer fits
        runner.invalidate(session, project_id, "script")
    elif "music" in changed:
        runner.invalidate(session, project_id, "render")
    for field, value in fields.items():
        setattr(project, field, value)
    session.flush()
    return ProjectOut.model_validate(project)


def delete(session: Session, project_id: str) -> None:
    session.delete(_get(session, project_id))
    session.flush()  # DB errors surface before any file is touched
    shutil.rmtree(project_dir(project_id), ignore_errors=True)


def resolve_id(session: Session, prefix: str) -> str:
    """Full id from a unique prefix, so the CLI can take `3fa8` instead of 32 hex chars."""
    ids = list(session.scalars(select(Project.id).where(Project.id.startswith(prefix)).limit(2)))
    if not ids:
        raise NotFound(f"Project {prefix} tidak ditemukan")
    if len(ids) > 1:
        raise ReelcraftError(
            f"Id {prefix} cocok dengan lebih dari satu project, ketik lebih panjang"
        )
    return ids[0]


def templates() -> dict[str, str]:
    """Narration presets: key to description (empty for the free-form one)."""
    return TEMPLATES


def music_moods() -> list[str]:
    """Mood folders that have at least one track."""
    return music.moods()
