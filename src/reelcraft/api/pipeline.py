import asyncio
import json
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from reelcraft.api.deps import get_session
from reelcraft.pipeline import runner
from reelcraft.services import discovery, media, pipeline, qc, scripts, timeline
from reelcraft.services.discovery import DiscoverOut
from reelcraft.services.media import MediaOut, PermissionIn, SceneOut
from reelcraft.services.pipeline import StepRunOut
from reelcraft.services.qc import ReportOut
from reelcraft.services.scripts import ScriptText
from reelcraft.services.timeline import FramingIn, Timeline
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_file

router = APIRouter(prefix="/projects/{project_id}", tags=["pipeline"])
Db = Annotated[Session, Depends(get_session)]
EVENT_POLL_SECONDS = 0.5
HEARTBEAT_SECONDS = 15


class MediaIn(BaseModel):
    source: str  # URL, or a path on the machine running the server


class MediaBatchIn(BaseModel):
    sources: list[str]


class ScriptIn(BaseModel):
    text: str


class OrderIn(BaseModel):
    order: list[int]  # clip indexes in their new order


class RunIn(BaseModel):
    start: str | None = None  # default: first step not done
    end: str | None = None


@router.get("/media")
def list_media(project_id: str, db: Db) -> list[MediaOut]:
    return media.list_for(db, project_id)


@router.post("/media", status_code=201)
def add_media(project_id: str, data: MediaIn, db: Db) -> MediaOut:
    return media.add(db, project_id, data.source)


@router.post("/media/batch", status_code=201)
def add_media_batch(project_id: str, data: MediaBatchIn, db: Db) -> list[MediaOut]:
    return media.add_many(db, project_id, data.sources)


@router.get("/discover")
def discover_footage(
    project_id: str,
    db: Db,
    q: str,
    sources: Annotated[list[str] | None, Query()] = None,
    limit: int = 12,
    min_duration: float | None = None,
    max_duration: float | None = None,
    free_only: bool = False,
    hide_imported: bool = False,
    vertical_only: bool = False,
) -> DiscoverOut:
    """Search footage on YouTube, Pexels, Pixabay and Archive.org."""
    return discovery.search(
        db,
        project_id,
        q,
        sources,
        min(limit, 50),
        min_duration,
        max_duration,
        free_only,
        hide_imported,
        vertical_only,
    )


@router.post("/media/upload", status_code=201)
def upload_media(project_id: str, file: UploadFile, db: Db) -> MediaOut:
    return media.upload(db, project_id, file.filename or "upload.mp4", file.file)


@router.put("/media/{media_id}/permission")
def set_media_permission(project_id: str, media_id: str, data: PermissionIn, db: Db) -> MediaOut:
    """Mark footage as used with its owner's permission (or the user's own), or undo that."""
    return media.set_permission(db, project_id, media_id, data)


@router.delete("/media/{media_id}", status_code=204)
def remove_media(project_id: str, media_id: str, db: Db) -> None:
    media.remove(db, project_id, media_id)


@router.get("/scenes")
def list_scenes(project_id: str, db: Db) -> list[SceneOut]:
    return media.scenes_for(db, project_id)


@router.get("/script")
def get_script(project_id: str, db: Db) -> ScriptText:
    return scripts.get(db, project_id)


@router.put("/script")
def save_script(project_id: str, data: ScriptIn, db: Db) -> ScriptText:
    return scripts.save(db, project_id, data.text)


@router.get("/qc")
def get_qc(project_id: str, db: Db) -> dict[str, ReportOut | None]:
    """Last quality report per checked step."""
    return qc.reports(db, project_id)


@router.post("/qc/{step}")
def recheck(project_id: str, step: str, db: Db) -> ReportOut:
    return qc.check(db, project_id, step)


@router.post("/script/fix")
def fix_script(project_id: str, db: Db) -> ReportOut:
    """Repair what QC can without a person: labels, too long or too short sentences."""
    return qc.fix_script(db, project_id)


@router.get("/timeline")
def get_timeline(project_id: str, db: Db) -> Timeline | None:
    return timeline.get(db, project_id)


@router.put("/timeline")
def reorder_timeline(project_id: str, data: OrderIn, db: Db) -> Timeline:
    return timeline.reorder(db, project_id, data.order)


@router.patch("/timeline/clips/{index}")
def set_clip_framing(project_id: str, index: int, data: FramingIn, db: Db) -> Timeline:
    """Correct one clip's smart crop: its focus or a fixed position."""
    return timeline.set_framing(db, project_id, index, data)


@router.get("/steps")
def list_steps(project_id: str, db: Db) -> list[StepRunOut]:
    return pipeline.status(db, project_id)


@router.post("/run", status_code=202)
def run_pipeline(project_id: str, data: RunIn) -> list[StepRunOut]:
    """Queue the run for the server worker; follow it via /events."""
    runner.claim(project_id, data.start, data.end, queue=True)
    with session_scope() as s:
        return pipeline.status(s, project_id)


@router.post("/cancel", status_code=204)
def cancel_pipeline(project_id: str) -> None:
    runner.request_cancel(project_id)


@router.get(
    "/events",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {}}}},
)
async def pipeline_events(project_id: str, request: Request) -> StreamingResponse:
    """Server-sent events: the step list whenever it changes (works for CLI runs too)."""

    def snapshot() -> str:
        with session_scope() as s:
            return json.dumps([r.model_dump(mode="json") for r in pipeline.status(s, project_id)])

    first = await asyncio.to_thread(snapshot)  # 404 before the stream starts, not inside it

    async def stream() -> AsyncIterator[str]:
        last, idle = first, 0.0
        yield f"data: {first}\n\n"
        while not await request.is_disconnected():
            await asyncio.sleep(EVENT_POLL_SECONDS)
            current = await asyncio.to_thread(snapshot)
            idle += EVENT_POLL_SECONDS
            if current != last:
                last, idle = current, 0.0
                yield f"data: {current}\n\n"
            elif idle >= HEARTBEAT_SECONDS:
                idle = 0.0
                yield ": keep-alive\n\n"

    return StreamingResponse(stream(), media_type="text/event-stream")


@router.get("/files/{path:path}", response_class=FileResponse)
def project_file_response(project_id: str, path: str) -> FileResponse:
    """Thumbnails, media and renders of the project (path relative to its dir)."""
    file = project_file(project_id, path)
    if not file:
        raise HTTPException(404, "File tidak ditemukan")
    return FileResponse(file)
