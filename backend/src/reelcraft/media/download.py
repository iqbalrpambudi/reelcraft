from collections.abc import Callable
from pathlib import Path
from typing import Any

from yt_dlp import YoutubeDL

from reelcraft.core.errors import ReelcraftError


def is_url(source: str) -> bool:
    return source.startswith(("http://", "https://"))


def download(
    url: str, dest_stem: Path, on_progress: Callable[[int], None]
) -> tuple[Path, dict[str, Any]]:
    """Best video up to 1080p merged to mp4 (needs ffmpeg); the final file path and what the
    site says about the video (license, uploader, ...)."""

    def hook(d: dict[str, Any]) -> None:
        total = d.get("total_bytes") or d.get("total_bytes_estimate")
        if d["status"] == "downloading" and total:
            on_progress(int(d.get("downloaded_bytes", 0) * 100 / total))

    opts = {
        "outtmpl": f"{dest_stem}.%(ext)s",
        "format": "bv*[height<=1080]+ba/b[height<=1080]/b",
        "merge_output_format": "mp4",
        "noplaylist": True,
        "quiet": True,
        "noprogress": True,
        "progress_hooks": [hook],
        # YouTube hides HD formats behind a JS challenge; the solver ships in yt-dlp[default]
        # (yt-dlp-ejs) and node comes bundled with it, so no remote script download is needed
        "js_runtimes": {"deno": {}, "node": {}},
    }
    dest_stem.parent.mkdir(parents=True, exist_ok=True)
    with YoutubeDL(opts) as ydl:  # pyright: ignore[reportArgumentType]
        info = ydl.extract_info(url, download=True)
    files = [d["filepath"] for d in (info or {}).get("requested_downloads") or []]
    if not files:
        raise ReelcraftError(f"Gagal mengunduh {url}")
    return Path(files[0]), dict(info or {})


def preview(url: str, dest: Path) -> Path:
    """A small mp4 copy of an online video, only to watch it in the browser; kept at `dest`."""
    if dest.is_file():
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    opts = {
        "outtmpl": f"{dest.with_suffix('')}.%(ext)s",
        "format": "b[width<=480][ext=mp4]/b[height<=480][ext=mp4]/b[width<=480]/b[height<=480]/b",
        "noplaylist": True,
        "quiet": True,
        "noprogress": True,
    }
    with YoutubeDL(opts) as ydl:  # pyright: ignore[reportArgumentType]
        info = ydl.extract_info(url, download=True)
    files = [d["filepath"] for d in (info or {}).get("requested_downloads") or []]
    if not files:
        raise ReelcraftError(f"Gagal mengunduh {url}")
    Path(files[0]).replace(dest)
    return dest


def about(url: str) -> tuple[str, str]:
    """Title and description of an online video, without downloading it."""
    opts = {
        "quiet": True,
        "noprogress": True,
        "skip_download": True,
        "noplaylist": True,
        "js_runtimes": {"deno": {}, "node": {}},
    }
    with YoutubeDL(opts) as ydl:  # pyright: ignore[reportArgumentType]
        info = ydl.extract_info(url, download=False) or {}
    return str(info.get("title") or ""), str(info.get("description") or "")
