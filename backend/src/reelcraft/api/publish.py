from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from reelcraft.ai.publishing import Post
from reelcraft.api.deps import get_session
from reelcraft.services import publishing

router = APIRouter(tags=["publish"])
Db = Annotated[Session, Depends(get_session)]


@router.get("/projects/{project_id}/publish")
def get_post(project_id: str, db: Db) -> Post | None:
    """The last titles, caption and hashtags made for the video; null if none yet."""
    return publishing.get(db, project_id)


@router.post("/projects/{project_id}/publish")
def make_post(project_id: str, db: Db, lang: Literal["en", "id"] = "id") -> Post:
    """Write new titles, caption and hashtags from the script with the text model."""
    return publishing.generate(db, project_id, lang)


class SendIn(BaseModel):
    mode: Literal["draft", "queue", "schedule", "now"] = "draft"
    scheduled_at: datetime | None = None


@router.get("/projects/{project_id}/publish/eksis")
def get_sent(project_id: str) -> dict | None:
    """What eksis last answered for this video; null if never sent."""
    return publishing.sent(project_id)


@router.post("/projects/{project_id}/publish/eksis")
def send(project_id: str, body: SendIn, db: Db) -> dict:
    """Upload the approved render and create the post in eksis (draft unless told otherwise)."""
    return publishing.post(db, project_id, body.mode, body.scheduled_at)


@router.post("/projects/{project_id}/publish/eksis/refresh")
def refresh(project_id: str, db: Db) -> dict:
    return publishing.refresh(db, project_id)
