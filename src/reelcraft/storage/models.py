from datetime import datetime
from uuid import uuid4

from sqlalchemy import JSON, Boolean, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from reelcraft.storage.db import Base, UTCDateTime, utcnow


def _uuid() -> str:
    return uuid4().hex


class Niche(Base):
    """A theme of the channel with the format its videos take; Autopilot takes turns between
    them, oldest first (PRODUCT.md)."""

    __tablename__ = "niches"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    theme: Mapped[str] = mapped_column(Text)  # what the AI picks ideas within
    kind: Mapped[str] = mapped_column(String(20), default="reel")  # reel or explainer
    style: Mapped[str] = mapped_column(String(40), default="auto")  # of explainers
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(200))
    # reel: cut from footage by the pipeline here; explainer: animated by the claude-video engine
    kind: Mapped[str] = mapped_column(String(20), default="reel", server_default="reel")
    # Brief for the Script step: what the video is about and how to tell it
    topic: Mapped[str | None] = mapped_column(Text)
    template: Mapped[str] = mapped_column(String(40), default="auto")  # preset key
    instructions: Mapped[str | None] = mapped_column(Text)  # custom, added to the preset
    music: Mapped[str | None] = mapped_column(String(100))  # mood folder; None = no music
    autopilot: Mapped[bool] = mapped_column(Boolean, default=False)  # made by, and posted by, it
    # When the owner approved the render for posting; a newer render needs a new approval
    approved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    # The channel theme Autopilot made it for; None for manual projects or a deleted niche
    niche_id: Mapped[str | None] = mapped_column(
        ForeignKey("niches.id", ondelete="SET NULL"), index=True
    )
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
    # free (reuse as is), credit (reuse naming the author), permission (the user's word), unknown
    rights: Mapped[str] = mapped_column(String(20), default="unknown", server_default="unknown")
    license: Mapped[str | None] = mapped_column(Text)  # as the source states it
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


class Account(Base):
    """A connected platform: YouTube channel (refresh token) or Facebook Page (page token)."""

    __tablename__ = "accounts"

    platform: Mapped[str] = mapped_column(String(20), primary_key=True)  # youtube, facebook
    remote_id: Mapped[str] = mapped_column(String(64))  # channel / page id
    name: Mapped[str] = mapped_column(String(200))
    token: Mapped[str] = mapped_column(Text)  # encrypted
    connected_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Post(Base):
    """One render sent to one platform. Uploaded as soon as it is queued; with publish_at the
    platform holds it until then, so the computer need not be on at posting time."""

    __tablename__ = "posts"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    platform: Mapped[str] = mapped_column(String(20))
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    privacy: Mapped[str] = mapped_column(String(20), default="public")  # YouTube only
    publish_at: Mapped[datetime | None] = mapped_column(UTCDateTime, index=True)  # None = now
    status: Mapped[str] = mapped_column(
        String(20), default="queued"
    )  # queued, uploading, done, failed
    progress: Mapped[int] = mapped_column(Integer, default=0)
    remote_id: Mapped[str | None] = mapped_column(String(64))
    url: Mapped[str | None] = mapped_column(String(300))
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
