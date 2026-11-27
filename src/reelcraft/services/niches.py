"""The channel's niches: themes with the format their videos take. Autopilot takes turns
between them (ADR 0013)."""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.pipeline.steps.anicraft.engine import STYLES as ANICRAFT_STYLES
from reelcraft.pipeline.steps.explainer.engine import STYLES
from reelcraft.services.projects import Kind
from reelcraft.storage.models import Niche, Project

Theme = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class NicheIn(BaseModel):
    theme: Theme
    kind: Kind = "reel"
    style: str = "auto"  # explainer style; reels ignore it


class NicheOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    theme: str
    kind: str
    style: str
    created_at: datetime


def _check(data: NicheIn) -> None:
    if data.kind == "anicraft":
        if data.style not in ANICRAFT_STYLES:
            raise ReelcraftError(f"Gaya tidak dikenal. Pilihan: {', '.join(ANICRAFT_STYLES)}")
    elif data.style not in STYLES:
        raise ReelcraftError(f"Gaya tidak dikenal. Pilihan: {', '.join(STYLES)}")


def _get(session: Session, niche_id: str) -> Niche:
    niche = session.get(Niche, niche_id)
    if not niche:
        raise NotFound(f"Niche {niche_id} tidak ditemukan")
    return niche


def list_all(session: Session) -> list[NicheOut]:
    """In turn order: oldest first."""
    rows = session.scalars(select(Niche).order_by(Niche.created_at))
    return [NicheOut.model_validate(n) for n in rows]


def create(session: Session, data: NicheIn) -> NicheOut:
    _check(data)
    niche = Niche(**data.model_dump())
    session.add(niche)
    session.flush()
    return NicheOut.model_validate(niche)


def update(session: Session, niche_id: str, data: NicheIn) -> NicheOut:
    _check(data)
    niche = _get(session, niche_id)
    for field, value in data.model_dump().items():
        setattr(niche, field, value)
    session.flush()
    return NicheOut.model_validate(niche)


def delete(session: Session, niche_id: str) -> None:
    """Its projects stay; they just no longer belong to a niche."""
    session.delete(_get(session, niche_id))
    session.flush()


def next_turn(session: Session) -> Niche:
    """The niche after the one Autopilot made its last video for; the first one to start."""
    niches = list(session.scalars(select(Niche).order_by(Niche.created_at)))
    if not niches:
        raise ReelcraftError("Belum ada niche. Tambahkan di halaman Channel.")
    last = session.scalar(
        select(Project.niche_id)
        .where(Project.autopilot.is_(True), Project.niche_id.is_not(None))
        .order_by(Project.created_at.desc())
        .limit(1)
    )
    ids = [n.id for n in niches]
    return niches[(ids.index(last) + 1) % len(niches)] if last in ids else niches[0]
