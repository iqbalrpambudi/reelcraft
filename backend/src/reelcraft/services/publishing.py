import asyncio
import json
from datetime import datetime
from typing import Literal

from sqlalchemy.orm import Session

from reelcraft.ai import publishing
from reelcraft.ai.models import llm_model, retrying
from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.pipeline.steps.render import OUTPUT
from reelcraft.publish.eksis import Eksis
from reelcraft.services import review
from reelcraft.storage import script, settings
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Project

FILE = "publish.json"


def get(session: Session, project_id: str) -> publishing.Post | None:
    if not session.get(Project, project_id):
        raise NotFound(f"Project {project_id} tidak ditemukan")
    path = project_dir(project_id) / FILE
    return publishing.Post.model_validate_json(path.read_text()) if path.is_file() else None


def generate(
    session: Session, project_id: str, lang: Literal["en", "id"] = "id"
) -> publishing.Post:
    """Ask the text model for titles, caption and hashtags; the last result is kept on disk."""
    project = session.get(Project, project_id)
    if not project:
        raise NotFound(f"Project {project_id} tidak ditemukan")
    current = script.load(project_id)
    if not current or not current.segments:
        raise ReelcraftError("Belum ada naskah: judul dan caption ditulis dari narasi.")
    topic = project.topic or current.title or project.name
    narration = "\n".join(current.segments)
    model = llm_model()
    post = retrying(lambda: asyncio.run(publishing.write(model, topic, narration, lang)))
    (project_dir(project_id) / FILE).write_text(post.model_dump_json())
    return post


SENT = "eksis.json"  # what eksis answered: post id, status, per-channel result


def sent(project_id: str) -> dict | None:
    path = project_dir(project_id) / SENT
    return json.loads(path.read_text()) if path.is_file() else None


def _client(session: Session) -> tuple[Eksis, list[str]]:
    key = settings.get(session, "eksis_api_key")
    channels = [c.strip() for c in (settings.get(session, "eksis_channels") or "").split(",")]
    channels = [c for c in channels if c]
    if not key or not channels:
        raise ReelcraftError("Isi API key dan channel eksis di Pengaturan > Posting")
    return Eksis(key), channels


def post(
    session: Session,
    project_id: str,
    mode: Literal["draft", "queue", "schedule", "now"] = "draft",
    scheduled_at: datetime | None = None,
) -> dict:
    """Send the approved render with its caption to eksis. Draft by default: nothing goes public."""
    project = session.get(Project, project_id)
    if not project:
        raise NotFound(f"Project {project_id} tidak ditemukan")
    if mode == "schedule" and not (scheduled_at and scheduled_at.tzinfo):
        raise ReelcraftError("Jadwal butuh waktu lengkap dengan zona waktu")
    if not review.approved(session, project):
        raise ReelcraftError("Setujui video dulu sebelum diposting")
    text = get(session, project_id)
    if not text:
        raise ReelcraftError("Buat judul dan caption dulu")
    video = project_dir(project_id) / OUTPUT
    client, channels = _client(session)
    caption = f"{text.caption}\n\n" + " ".join(f"#{t}" for t in text.hashtags)
    media = client.upload(video)
    result = client.create_post(
        media,
        caption.strip(),
        channels,
        mode,
        scheduled_at.isoformat() if scheduled_at else None,
        text.titles[0] if text.titles else project.name,
    )
    (project_dir(project_id) / SENT).write_text(json.dumps(result))
    return result


def refresh(session: Session, project_id: str) -> dict:
    """Read the post again from eksis: publishing runs in the background."""
    current = sent(project_id)
    if not current:
        raise ReelcraftError("Video ini belum dikirim ke eksis")
    client, _ = _client(session)
    result = client.status(current["id"])
    (project_dir(project_id) / SENT).write_text(json.dumps(result))
    return result
