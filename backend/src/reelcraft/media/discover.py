"""Footage search across sources. Every result's `url` is something media.add can fetch."""

import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote

from yt_dlp import YoutubeDL

from reelcraft.core.errors import ReelcraftError

SOURCES = ("youtube",)
YOUTUBE_CC = "EgIwAQ%253D%253D"  # YouTube's own search filter: Creative Commons only


@dataclass
class Footage:
    source: str
    url: str  # what gets imported
    page: str  # where a person reads about it
    title: str
    thumbnail: str | None
    duration: float | None  # seconds
    license: str
    free: bool  # licensed for reuse without asking; YouTube never is by default
    author: str | None = None
    vertical: bool | None = None  # portrait, fits 9:16 without a crop; None = unknown


def search(
    source: str,
    query: str,
    limit: int,
    free_only: bool = False,
) -> list[Footage]:
    if source not in SOURCES:
        raise ReelcraftError(f"Sumber tidak dikenal: {source}. Pilihan: {', '.join(SOURCES)}")
    return _youtube(query, limit, free_only)


def _ytsearch(query: str, limit: int, cc: bool = False) -> list[dict[str, Any]]:
    opts = {"extract_flat": True, "quiet": True, "noprogress": True, "playlistend": limit}
    target = (
        f"https://www.youtube.com/results?search_query={quote(query)}&sp={YOUTUBE_CC}"
        if cc
        else f"ytsearch{limit}:{query}"
    )
    with YoutubeDL(opts) as ydl:  # pyright: ignore[reportArgumentType]
        info = ydl.extract_info(target, download=False)
    # A search answers with a plain list; the stubs also allow lazy paged playlists
    return list((info or {}).get("entries") or [])  # pyright: ignore[reportArgumentType]


def _youtube(query: str, limit: int, cc: bool = False) -> list[Footage]:
    """With cc, only videos licensed Creative Commons BY (YouTube's only CC option): reusable
    with credit. Ingest reads each video's licence again before it counts."""
    return [
        Footage(
            source="youtube",
            url=e["url"],
            page=e["url"],
            title=e.get("title") or e["url"],
            thumbnail=next((t["url"] for t in e.get("thumbnails") or []), None),
            duration=e.get("duration"),
            license="Creative Commons BY (YouTube)" if cc else "YouTube (cek izin pemilik)",
            free=cc,
            author=e.get("channel"),
            vertical=True if "/shorts/" in e["url"] else None,  # flat search has no size
        )
        for e in _ytsearch(query, limit, cc)[:limit]
        if e.get("url")
    ]


def _portrait(width: Any, height: Any) -> bool | None:
    if not (isinstance(width, int) and isinstance(height, int) and width and height):
        return None
    return height > width


def _title_from_page(url: str | None) -> str | None:
    """Pexels pages are /video/<words>-<id>/; the API has no title."""
    match = re.search(r"/video/(.+)-\d+/?$", url or "")
    return match.group(1).replace("-", " ").capitalize() if match else None


# --- Footage finder: one listing per source and one probe per video ---------------------------


def tiktok_account(text: str) -> str:
    """The account's page URL from `@name`, `name` or a URL; yt-dlp lists its videos but cannot
    search TikTok by keyword or tag."""
    match = re.search(r"tiktok\.com/@([\w.]+)", text) or re.fullmatch(r"@?([\w.]+)", text.strip())
    if not match:
        raise ReelcraftError(f"Bukan akun TikTok: {text}")
    return f"https://www.tiktok.com/@{match.group(1)}"


def listing(platform: str, target: str, start: int, count: int) -> list[dict[str, Any]]:
    """Results `start`+1 .. `start`+`count` of a Bilibili keyword or a TikTok account, flat: a
    URL, and whatever the platform lists without opening each video.
    shortcut: Bilibili's search is paged by yt-dlp from the first page every time, so going deep
    costs a request per page; fine for tens of results, not for hundreds."""
    if platform == "bilibili":
        source = f"bilisearch{start + count}:{target}"
    elif platform == "tiktok":
        source = tiktok_account(target)
    else:
        raise ReelcraftError(f"Platform tidak dikenal: {platform}")
    opts = {
        "quiet": True,
        "no_warnings": True,
        "extract_flat": True,
        "playlist_items": f"{start + 1}-{start + count}",
    }
    with YoutubeDL(opts) as ydl:  # pyright: ignore[reportArgumentType]
        info = ydl.extract_info(source, download=False)
    return [
        {
            "url": url,
            "title": e.get("title"),
            "duration": e.get("duration"),
            "uploader": e.get("uploader") or e.get("channel"),
            "thumbnail": next((t["url"] for t in e.get("thumbnails") or [] if t.get("url")), None),
        }
        for e in (info or {}).get("entries") or []
        if e and (url := e.get("url"))
    ]


def probe(url: str) -> dict[str, Any]:
    """What a video is, from opening it; one video even when the URL is part of a series."""
    with YoutubeDL({"quiet": True, "no_warnings": True, "noplaylist": True}) as ydl:  # pyright: ignore[reportArgumentType]
        info = ydl.extract_info(url, download=False)
    if not info:
        raise ReelcraftError("Video tidak bisa dibaca")
    return {
        "url": info.get("webpage_url") or url,
        "title": info.get("title"),
        "duration": info.get("duration"),
        "width": info.get("width"),
        "height": info.get("height"),
        "uploader": info.get("uploader") or info.get("channel"),
        "thumbnail": info.get("thumbnail"),
    }
