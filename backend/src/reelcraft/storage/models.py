from datetime import datetime
from uuid import uuid4

from sqlalchemy import JSON, Boolean, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from reelcraft.storage.db import Base, UTCDateTime, utcnow


def _uuid() -> str:
    return uuid4().hex


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(200))
    # Brief for the Script step: what the video is about and how to tell it
    topic: Mapped[str | None] = mapped_column(Text)
    template: Mapped[str] = mapped_column(String(40), default="auto")  # preset key
    instructions: Mapped[str | None] = mapped_column(Text)  # custom, added to the preset
    music: Mapped[str | None] = mapped_column(String(100))  # mood folder; None = no music
    # When the owner approved the render for posting; a newer render needs a new approval
    approved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class Media(Base):
    """A source video: added as a path or URL (pending), made local and probed by Ingest (ready)."""

    __tablename__ = "media"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    source: Mapped[str] = mapped_column(Text)  # URL or absolute local path, as added
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending, ready, failed
    file: Mapped[str | None] = mapped_column(String(500))  # relative to the project dir
    duration: Mapped[float | None] = mapped_column(Float)
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    fps: Mapped[float | None] = mapped_column(Float)
    error: Mapped[str | None] = mapped_column(Text)
    author: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Scene(Base):
    __tablename__ = "scenes"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    media_id: Mapped[str] = mapped_column(ForeignKey("media.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    start: Mapped[float] = mapped_column(Float)  # seconds
    end: Mapped[float] = mapped_column(Float)
    thumbnail: Mapped[str | None] = mapped_column(String(500))  # relative to the project dir
    # Filled by the Tag step; None = not described yet
    description: Mapped[str | None] = mapped_column(Text)
    tags: Mapped[list[str] | None] = mapped_column(JSON)
    tag_error: Mapped[str | None] = mapped_column(Text)


class StepRun(Base):
    """Latest state of one pipeline step of one project."""

    __tablename__ = "step_runs"

    project_id: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True
    )
    step: Mapped[str] = mapped_column(String(20), primary_key=True)
    # pending; reserved (claimed by an in-process run, e.g. the CLI) or queued (waiting for the
    # server worker); running; done, failed, cancelled
    status: Mapped[str] = mapped_column(String(20), default="pending")
    queued_at: Mapped[datetime | None] = mapped_column(UTCDateTime)  # FIFO order of the queue
    progress: Mapped[int] = mapped_column(Integer, default=0)
    message: Mapped[str | None] = mapped_column(Text)
    error: Mapped[str | None] = mapped_column(Text)
    cancel_requested: Mapped[bool] = mapped_column(Boolean, default=False)
    started_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Job(Base):
    """One execution of a range of steps (CLI or server worker): the run history."""

    __tablename__ = "jobs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    steps: Mapped[list[str]] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(20), default="running")  # then done/failed/cancelled
    step: Mapped[str | None] = mapped_column(String(20))  # the one running, or where it ended
    error: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Setting(Base):
    """A value saved from the web or CLI; secrets are stored encrypted."""

    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class FootageSource(Base):
    """Something the Footage finder searches again and again: a Bilibili keyword or a TikTok
    account. `cursor` is how many of its results were already looked at, so a repeat search goes
    deeper instead of returning the same top hits."""

    __tablename__ = "footage_sources"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    platform: Mapped[str] = mapped_column(String(20))  # bilibili (keyword), tiktok (account)
    target: Mapped[str] = mapped_column(Text)  # the keyword, or the account's URL
    cursor: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Footage(Base):
    """A video the owner may use. Once a row exists the finder never offers that video again, so
    marking one (candidate or rejected) is what makes searches move on."""

    __tablename__ = "footage"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    key: Mapped[str] = mapped_column(String(300), unique=True)  # the URL, normalised
    url: Mapped[str] = mapped_column(Text)  # what media.add fetches
    platform: Mapped[str] = mapped_column(String(20))
    title: Mapped[str | None] = mapped_column(Text)
    thumbnail: Mapped[str | None] = mapped_column(Text)
    duration: Mapped[float | None] = mapped_column(Float)
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    uploader: Mapped[str | None] = mapped_column(Text)
    source_id: Mapped[str | None] = mapped_column(
        ForeignKey("footage_sources.id", ondelete="SET NULL"), index=True
    )
    status: Mapped[str] = mapped_column(
        String(20), default="new"
    )  # new, candidate, rejected, error
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
