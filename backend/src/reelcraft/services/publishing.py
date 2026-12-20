import asyncio

from sqlalchemy.orm import Session

from reelcraft.ai import publishing
from reelcraft.ai.models import llm_model, retrying
from reelcraft.core.errors import NotFound, ReelcraftError
from reelcraft.storage import script
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Project

FILE = "publish.json"


def get(session: Session, project_id: str) -> publishing.Post | None:
    if not session.get(Project, project_id):
        raise NotFound(f"Project {project_id} tidak ditemukan")
    path = project_dir(project_id) / FILE
    return publishing.Post.model_validate_json(path.read_text()) if path.is_file() else None


def generate(session: Session, project_id: str) -> publishing.Post:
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
    post = retrying(lambda: asyncio.run(publishing.write(model, topic, narration)))
    (project_dir(project_id) / FILE).write_text(post.model_dump_json())
    return post
