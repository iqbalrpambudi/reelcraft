from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from reelcraft.api.deps import get_session
from reelcraft.services import finder
from reelcraft.services.finder import FoundOut, SourceIn, SourceOut, Status, StatusOut

router = APIRouter(prefix="/finder", tags=["finder"])
Db = Annotated[Session, Depends(get_session)]


class MarkIn(BaseModel):
    ids: list[str]
    status: Status


class SendIn(BaseModel):
    project_id: str
    ids: list[str]


class UrlsIn(BaseModel):
    urls: list[str]


@router.get("/footage")
def list_footage(db: Db, status: Status = "new") -> list[FoundOut]:
    return finder.list_footage(db, status)


@router.patch("/footage")
def mark_footage(data: MarkIn, db: Db) -> dict[str, int]:
    """Candidate, rejected or back to new, for one video or a checked batch."""
    return {"updated": finder.mark(db, data.ids, data.status)}


@router.post("/send")
def send_footage(data: SendIn, db: Db) -> dict[str, int]:
    """Add the videos to a project's media; its run downloads them."""
    return {"added": finder.send_to_project(db, data.project_id, data.ids)}


@router.get("/sources")
def list_sources(db: Db) -> list[SourceOut]:
    return finder.sources(db)


@router.post("/sources", status_code=201)
def add_source(data: SourceIn, db: Db) -> SourceOut:
    return finder.add_source(db, data)


@router.delete("/sources/{source_id}", status_code=204)
def delete_source(source_id: str, db: Db) -> None:
    finder.delete_source(db, source_id)


@router.post("/sources/{source_id}/search", status_code=202)
def search_source(source_id: str) -> None:
    """Looks further into the source in the background; poll /finder/status."""
    finder.search(source_id)


@router.post("/urls", status_code=202)
def add_urls(data: UrlsIn) -> None:
    """Videos found elsewhere, added as new."""
    finder.add_urls(data.urls)


@router.get("/status")
def get_status() -> StatusOut:
    return finder.status()
