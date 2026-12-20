"""Footage finder: sources (a Bilibili keyword, a TikTok account) searched again and again, and
the videos they turn up. A video marked candidate or rejected is never offered again, and each
source remembers how deep it looked, so repeating a search goes on to results not seen yet."""

import threading
import time
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

import structlog
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from reelcraft.core.config import get_settings
from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.media import discover, download
from reelcraft.services import media
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Footage, FootageSource, Project

log = structlog.get_logger(__name__)
Status = Literal["new", "candidate", "rejected", "error"]
WANT = 10  # new videos a search aims for
FETCH = 20  # results looked at per round, about twice WANT: some are marked already
ROUNDS = 3  # rounds per search, so one click never hammers a platform
PROBE_GAP = 2.0  # seconds between Bilibili requests; faster and it answers 412 (precondition)
PLATFORM = {"bilibili": "Bilibili", "tiktok": "TikTok"}
_lock = threading.Lock()  # one search at a time: two at once is what Bilibili refuses
_state = {"running": False, "message": "", "added": 0}


class SourceIn(BaseModel):
    platform: Literal["bilibili", "tiktok"]
    target: str


class SourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    platform: str
    target: str
    cursor: int  # results already looked at


class FoundOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    url: str
    platform: str
    title: str | None
    thumbnail: str | None
    duration: float | None
    width: int | None
    height: int | None
    uploader: str | None
    source_id: str | None
    status: str
    error: str | None
    created_at: datetime


class StatusOut(BaseModel):
    running: bool
    message: str
    added: int


def key_of(url: str) -> str:
    """The same video written differently gets one key: no scheme or `www.`, no tracking query;
    only a part number (`?p=2`) is kept.
    shortcut: Bilibili's `av` and `BV` forms of one video get different keys; they only meet
    again if both come through search, which always answers with the `av` form."""
    parts = urlparse(url.strip())
    host = (parts.hostname or "").lower().removeprefix("www.")
    part = next((q for q in parts.query.split("&") if q.startswith("p=")), "")
    return f"{host}{parts.path.rstrip('/')}" + (f"?{part}" if part else "")


def _platform(url: str) -> str:
    host = urlparse(url).hostname or ""
    for name in ("bilibili", "tiktok"):
        if name in host:
            return name
    return "other"


def add_source(session: Session, data: SourceIn) -> SourceOut:
    target = discover.tiktok_account(data.target) if data.platform == "tiktok" else data.target
    target = target.strip()
    if not target:
        raise ReelcraftError("Kata kunci atau akun kosong")
    found = session.scalar(
        select(FootageSource).where(
            FootageSource.platform == data.platform, FootageSource.target == target
        )
    )
    source = found or FootageSource(platform=data.platform, target=target)
    session.add(source)
    session.flush()
    return SourceOut.model_validate(source)


def sources(session: Session) -> list[SourceOut]:
    rows = session.scalars(select(FootageSource).order_by(FootageSource.created_at))
    return [SourceOut.model_validate(s) for s in rows]


def delete_source(session: Session, source_id: str) -> None:
    source = session.get(FootageSource, source_id)
    if not source:
        raise NotFound(f"Sumber {source_id} tidak ditemukan")
    session.delete(source)  # its videos stay, with their marks


def list_footage(session: Session, status: Status, limit: int = 300) -> list[FoundOut]:
    rows = session.scalars(
        select(Footage)
        .where(Footage.status == status)
        .order_by(Footage.created_at.desc())
        .limit(limit)
    )
    return [FoundOut.model_validate(f) for f in rows]


def preview(session: Session, footage_id: str) -> Path:
    row = session.get(Footage, footage_id)
    if not row:
        raise NotFound(f"Footage {footage_id} tidak ditemukan")
    return download.preview(row.url, get_settings().data_dir / "previews" / f"{row.id}.mp4")


def mark(session: Session, ids: list[str], status: Status) -> int:
    rows = session.scalars(select(Footage).where(Footage.id.in_(ids))).all()
    for row in rows:
        row.status, row.error = status, None
    return len(rows)


def send_to_project(session: Session, project_id: str, ids: list[str]) -> int:
    """Candidates (or any picked videos) become the project's media, to be ingested by its run."""
    if not session.get(Project, project_id):
        raise NotFound(f"Project {project_id} tidak ditemukan")
    urls = list(session.scalars(select(Footage.url).where(Footage.id.in_(ids))))
    return len(media.add_many(session, project_id, urls)) if urls else 0


def status() -> StatusOut:
    return StatusOut(**_state)


def _start(work: Callable[[], None], wait: bool) -> None:
    if not _lock.acquire(blocking=False):
        raise ReelcraftError("Pencarian lain sedang berjalan. Tunggu sampai selesai.")
    _state.update(running=True, message="", added=0)

    def run() -> None:
        try:
            work()
        except Exception as e:  # shown in the page; the finder must not die with one search
            log.exception("finder.failed")
            _state["message"] = str(e)[:300]
        finally:
            _state["running"] = False
            _lock.release()

    thread = threading.Thread(target=run, name="finder", daemon=True)
    thread.start()
    if wait:
        thread.join()


def search(source_id: str, wait: bool = False) -> None:
    """Look further into a source, in the background: the page shows rows as they arrive."""
    with session_scope() as s:
        if not s.get(FootageSource, source_id):
            raise NotFound(f"Sumber {source_id} tidak ditemukan")
    _start(lambda: _search(source_id), wait)


def add_urls(urls: list[str], status: Status = "new", wait: bool = False) -> None:
    """Videos the owner found elsewhere, opened one by one in the background."""
    urls = [u.strip() for u in urls if u.strip()]
    if not urls:
        raise ReelcraftError("Tidak ada URL")
    _start(lambda: _add_urls(urls, status), wait)


def _row(url: str, platform: str, source_id: str | None, status: Status) -> Footage:
    return Footage(key=key_of(url), url=url, platform=platform, source_id=source_id, status=status)


def _fill(row: Footage, info: dict) -> None:
    for field in ("url", "title", "duration", "width", "height", "uploader", "thumbnail"):
        if info.get(field) is not None:
            setattr(row, field, info[field])


def _throttled(e: Exception) -> bool:
    return "412" in str(e) or "429" in str(e)


def _known(keys: list[str]) -> set[str]:
    with session_scope() as s:
        return set(s.scalars(select(Footage.key).where(Footage.key.in_(keys))))


def _search(source_id: str) -> None:
    with session_scope() as s:
        source = s.get(FootageSource, source_id)
        assert source is not None
        platform, target, cursor = source.platform, source.target, source.cursor
    for _ in range(ROUNDS):
        _state["message"] = f"Mencari hasil {cursor + 1}-{cursor + FETCH}..."
        try:
            entries = discover.listing(platform, target, cursor, FETCH)
        except Exception as e:
            if not _throttled(e):
                raise
            _state["message"] = f"{PLATFORM[platform]} menolak (terlalu cepat); coba lagi nanti."
            return
        if not entries:
            _state["message"] = "Tidak ada hasil lagi."
            return
        seen = _known([key_of(e["url"]) for e in entries])
        for done, entry in enumerate(entries):
            key = key_of(entry["url"])
            if key not in seen and "/cheese/" not in key:  # /cheese/ is a paid course
                row = _row(entry["url"], platform, source_id, "new")
                try:
                    # TikTok's listing already says what matters; Bilibili's says nothing
                    _fill(row, entry if platform == "tiktok" else discover.probe(entry["url"]))
                except Exception as e:
                    if _throttled(e):
                        _state["message"] = (
                            f"{PLATFORM[platform]} menolak (terlalu cepat); coba lagi nanti."
                        )
                        _save_cursor(source_id, cursor + done)
                        return
                    row.status, row.error = "error", str(e)[:300]
                with session_scope() as s:
                    s.add(row)
                seen.add(key)
                _state["added"] += row.status == "new"
                if platform == "bilibili":
                    time.sleep(PROBE_GAP)
        cursor += len(entries)
        _save_cursor(source_id, cursor)
        if _state["added"] >= WANT:
            break
    _state["message"] = f"{_state['added']} video baru."


def _save_cursor(source_id: str, cursor: int) -> None:
    with session_scope() as s:
        source = s.get(FootageSource, source_id)
        if source:
            source.cursor = cursor


def _add_urls(urls: list[str], status: Status) -> None:
    seen = _known([key_of(u) for u in urls])
    for url in urls:
        if key_of(url) in seen:
            continue
        platform = _platform(url)
        row = _row(url, platform, None, status)
        try:
            _fill(row, discover.probe(url))
        except Exception as e:
            if _throttled(e):
                _state["message"] = "Platform menolak (terlalu cepat); coba lagi nanti."
                return
            row.status, row.error = "error", str(e)[:300]
        with session_scope() as s:
            s.add(row)
        _state["added"] += row.status != "error"
        time.sleep(PROBE_GAP if platform == "bilibili" else 0)
    _state["message"] = f"{_state['added']} video ditambahkan."
