from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from reelcraft.api.deps import get_session
from reelcraft.services import niches
from reelcraft.services.niches import NicheIn, NicheOut

router = APIRouter(prefix="/niches", tags=["channel"])
Db = Annotated[Session, Depends(get_session)]


@router.get("")
def list_niches(db: Db) -> list[NicheOut]:
    """The channel's niches in Autopilot's turn order."""
    return niches.list_all(db)


@router.post("", status_code=201)
def create_niche(data: NicheIn, db: Db) -> NicheOut:
    return niches.create(db, data)


@router.put("/{niche_id}")
def update_niche(niche_id: str, data: NicheIn, db: Db) -> NicheOut:
    return niches.update(db, niche_id, data)


@router.delete("/{niche_id}", status_code=204)
def delete_niche(niche_id: str, db: Db) -> None:
    niches.delete(db, niche_id)
