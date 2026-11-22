from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from reelcraft.api.deps import get_session
from reelcraft.services import review
from reelcraft.services.review import ReviewItem

router = APIRouter(tags=["review"])
Db = Annotated[Session, Depends(get_session)]


class RejectIn(BaseModel):
    note: str


@router.get("/review")
def list_review(db: Db) -> list[ReviewItem]:
    """Stills to approve, Autopilot videos to approve for a slot, and failed runs."""
    return review.pending(db)


@router.post("/projects/{project_id}/review/approve", status_code=204)
def approve_video(project_id: str, db: Db) -> None:
    """The current render may be posted: Autopilot gives it the next free slot."""
    review.approve(db, project_id)


@router.post("/projects/{project_id}/review/reject", status_code=202)
def reject_video(project_id: str, data: RejectIn) -> None:
    """Make the video again with the note; follow it via the project's /events."""
    review.reject(project_id, data.note)
