import shutil
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from reelcraft.ai.scripting import TEMPLATES
from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.pipeline import runner
from reelcraft.pipeline.steps.anicraft.engine import DEFAULT_STYLE as ANICRAFT_DEFAULT_STYLE
from reelcraft.pipeline.steps.anicraft.engine import STYLES as ANICRAFT_STYLES
from reelcraft.pipeline.steps.explainer.engine import STYLES
from reelcraft.storage import music
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Project

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


Kind = Literal["reel", "explainer", "anicraft"]


class ProjectCreate(BaseModel):
    name: Name
    kind: Kind = "reel"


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
    kind: str
    topic: str | None
    template: str
    instructions: str | None
    music: str | None
    created_at: datetime
    updated_at: datetime


def _get(session: Session, project_id: str) -> Project:
    project = session.get(Project, project_id)
    if not project:
        raise NotFound(f"Project {project_id} tidak ditemukan")
    return project


def create(session: Session, data: ProjectCreate) -> ProjectOut:
    project = Project(name=data.name, kind=data.kind)
    if data.kind == "anicraft":
        project.template = ANICRAFT_DEFAULT_STYLE
    session.add(project)
    session.flush()  # fills id and timestamps
    return ProjectOut.model_validate(project)


def list_all(session: Session) -> list[ProjectOut]:
    rows = session.scalars(select(Project).order_by(Project.created_at.desc()))
    return [ProjectOut.model_validate(p) for p in rows]


def get(session: Session, project_id: str) -> ProjectOut:
    return ProjectOut.model_validate(_get(session, project_id))


def update(session: Session, project_id: str, data: ProjectUpdate) -> ProjectOut:
    project = _get(session, project_id)
    fields = data.model_dump(exclude_unset=True)
    for required in ("name", "template"):
        if fields.get(required, "") is None:
            del fields[required]
    storyboard = project.kind in ("explainer", "anicraft")
    if project.kind == "anicraft":
        choices = ANICRAFT_STYLES
    elif project.kind == "explainer":
        choices = STYLES
    else:
        choices = TEMPLATES
    if "template" in fields and fields["template"] not in choices:
        raise ReelcraftError(f"Template tidak dikenal. Pilihan: {', '.join(choices)}")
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
        runner.invalidate(session, project_id, "storyboard" if storyboard else "script")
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


def styles() -> dict[str, str]:
    """Visual styles of explainer projects: key to what the engine is told."""
    return STYLES


def anicraft_styles() -> dict[str, str]:
    """Visual styles of Anicraft projects: key to what the agent is told."""
    return ANICRAFT_STYLES


def music_moods() -> list[str]:
    """Mood folders that have at least one track."""
    return music.moods()
