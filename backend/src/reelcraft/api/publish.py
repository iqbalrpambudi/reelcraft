from typing import Annotated

from fastapi import APIRouter, Depends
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
def make_post(project_id: str, db: Db) -> Post:
    """Write new titles, caption and hashtags from the script with the text model."""
    return publishing.generate(db, project_id)
