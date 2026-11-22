from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from reelcraft.api.deps import get_session
from reelcraft.services import explainer, pipeline
from reelcraft.services.explainer import ExplainerOut
from reelcraft.services.pipeline import StepRunOut
from reelcraft.storage.db import session_scope

router = APIRouter(prefix="/projects/{project_id}/explainer", tags=["explainer"])
Db = Annotated[Session, Depends(get_session)]


class RevisionIn(BaseModel):
    note: str


@router.get("")
def get_explainer(project_id: str, db: Db) -> ExplainerOut:
    """Storyboard scenes, stills, Claude's notes and approval of an explainer project."""
    return explainer.get(db, project_id)


@router.post("/revise", status_code=202)
def revise_explainer(project_id: str, data: RevisionIn) -> list[StepRunOut]:
    """Queue Claude to change the storyboard as the note asks; follow it via /events."""
    explainer.revise(project_id, data.note)
    with session_scope() as s:
        return pipeline.status(s, project_id)


@router.post("/approve", status_code=202)
def approve_explainer(project_id: str) -> list[StepRunOut]:
    """Approve the storyboard and queue voice (ElevenLabs credits) and render."""
    explainer.approve(project_id)
    with session_scope() as s:
        return pipeline.status(s, project_id)
