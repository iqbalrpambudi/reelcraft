import shutil
from pathlib import Path

from sqlalchemy import select

from reelcraft.core.errors import ReelcraftError
from reelcraft.media.discover import rights
from reelcraft.media.download import download, is_url
from reelcraft.media.probe import probe
from reelcraft.pipeline.context import Cancelled, StepContext
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import UPLOADS
from reelcraft.storage.models import Media


def run(ctx: StepContext) -> None:
    """Make every pending media local (copy or download) and read its metadata."""
    with session_scope() as s:
        media = list(s.scalars(select(Media).where(Media.project_id == ctx.project_id)))
    if not media:
        raise ReelcraftError("Project belum punya media. Tambahkan dulu (`reelcraft media add`).")
    todo = [m for m in media if m.status != "ready"]
    failed = 0
    for i, m in enumerate(todo):
        label = f"Media {i + 1}/{len(todo)}"
        base = i * 100 // len(todo)

        def report(pct: int, base: int = base, label: str = label) -> None:
            ctx.progress(base + pct // len(todo), f"{label}: mengunduh {pct}%")

        try:
            ctx.progress(base, f"{label}: menyiapkan")
            stem = ctx.dir / "media" / m.id
            about: dict[str, object] = {}
            if is_url(m.source):
                path, site = download(m.source, stem, report)
                found, about["license"] = rights(m.source, site.get("license"))
                if m.rights != "permission":  # the user's word outranks the site's
                    about["rights"] = found
                about["author"] = m.author or site.get("channel") or site.get("uploader")
            else:
                path = stem.with_suffix(Path(m.source).suffix.lower() or ".mp4")
                path.parent.mkdir(parents=True, exist_ok=True)
                # Web uploads already live in the project: move them; never touch a user's file
                # resolve both: the data dir may sit behind a symlink (macOS /var -> /private/var)
                uploaded = Path(m.source).resolve().is_relative_to((ctx.dir / UPLOADS).resolve())
                (shutil.move if uploaded else shutil.copy2)(m.source, path)
            info = probe(path)
            fields = {
                "status": "ready",
                "file": str(path.relative_to(ctx.dir)),
                "duration": info.duration,
                "width": info.width,
                "height": info.height,
                "fps": info.fps,
                "error": None,
                **about,
            }
        except Cancelled:
            raise
        except Exception as e:
            failed += 1
            fields = {"status": "failed", "error": str(e)[:1000]}
        with session_scope() as s:
            row = s.get(Media, m.id)
            if row:  # removed meanwhile
                for k, v in fields.items():
                    setattr(row, k, v)
    if failed:
        raise ReelcraftError(f"{failed} dari {len(todo)} media gagal diproses")
