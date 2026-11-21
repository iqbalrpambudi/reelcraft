"""Footage search across sources. Every result's `url` is something media.add can fetch."""

import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, urlparse

import httpx
from yt_dlp import YoutubeDL

from reelcraft.core.errors import ReelcraftError

TIMEOUT = 20.0
SOURCES = ("youtube", "pexels", "pixabay", "archive")
YOUTUBE_CC = "EgIwAQ%253D%253D"  # YouTube's own search filter: Creative Commons only
# Licences that allow editing and monetised use: public domain, CC BY. Not NC / ND, and not
# BY-SA: it would put the whole video under BY-SA, which credits alone don't do
REUSABLE = ("publicdomain", "licenses/by/")
FREE_HOSTS = {"pexels.com": "Pexels License", "pixabay.com": "Pixabay Content License"}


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
    key: str | None = None,
    free_only: bool = False,
    vertical_only: bool = False,
) -> list[Footage]:
    if source not in SOURCES:
        raise ReelcraftError(f"Sumber tidak dikenal: {source}. Pilihan: {', '.join(SOURCES)}")
    if source in ("pexels", "pixabay") and not key:
        raise ReelcraftError(f"API key {source} belum diatur. Isi di Settings.")
    if source == "archive":  # mostly unlicensed: ask for licensed items rather than filter after
        return _archive(query, limit, free_only)
    if source == "pexels":  # the only API that can ask for portrait footage
        return _pexels(query, limit, key, vertical_only)
    if source == "youtube":
        return _youtube(query, limit, free_only)
    return _pixabay(query, limit, key)


def rights(url: str, license: str | None) -> tuple[str, str | None]:
    """What a downloaded video may be used for, from its host or stated licence: free, credit
    (CC BY, the author named), or unknown; and the licence to show for it."""
    host = urlparse(url).hostname or ""
    for domain, name in FREE_HOSTS.items():
        if host == domain or host.endswith(f".{domain}"):
            return "free", name
    text = (license or "").lower()
    if "publicdomain" in text or "public domain" in text:
        return "free", license
    # YouTube states CC BY as "Creative Commons Attribution license (reuse allowed)"
    if "licenses/by/" in text or text.startswith("creative commons attribution "):
        return "credit", license
    return "unknown", license


def _get_json(url: str, params: dict[str, Any], headers: dict[str, str] | None = None) -> Any:
    try:
        response = httpx.get(url, params=params, headers=headers, timeout=TIMEOUT)
    except httpx.HTTPError as e:
        raise ReelcraftError(f"Tidak bisa menghubungi {httpx.URL(url).host}: {e}") from e
    if response.status_code in (401, 403):
        raise ReelcraftError(f"{httpx.URL(url).host} menolak API key ({response.status_code})")
    if response.status_code >= 400:
        raise ReelcraftError(f"{httpx.URL(url).host} membalas {response.status_code}")
    return response.json()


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


def _pexels(query: str, limit: int, key: str | None, portrait: bool = False) -> list[Footage]:
    params: dict[str, Any] = {"query": query, "per_page": limit}
    if portrait:
        params["orientation"] = "portrait"
    data = _get_json("https://api.pexels.com/videos/search", params, {"Authorization": key or ""})
    out = []
    for v in data.get("videos") or []:
        files = [f for f in v.get("video_files") or [] if f.get("file_type") == "video/mp4"]
        # The biggest file that is still at most 1080p, like the downloader's own limit
        fits = [f for f in files if min(f.get("width") or 0, f.get("height") or 0) <= 1080]
        best = max(
            fits or files,
            key=lambda f: (f.get("width") or 0) * (f.get("height") or 0),
            default=None,
        )
        if best:
            out.append(
                Footage(
                    source="pexels",
                    url=best["link"],
                    page=v.get("url") or best["link"],
                    title=_title_from_page(v.get("url")) or f"Pexels {v.get('id')}",
                    thumbnail=v.get("image"),
                    duration=v.get("duration"),
                    license="Pexels License",
                    free=True,
                    author=(v.get("user") or {}).get("name"),
                    vertical=_portrait(v.get("width"), v.get("height")),
                )
            )
    return out


def _pixabay(query: str, limit: int, key: str | None) -> list[Footage]:
    data = _get_json(
        "https://pixabay.com/api/videos/",
        {"key": key, "q": query, "per_page": max(3, min(limit, 200))},  # Pixabay's bounds
    )
    out = []
    for h in data.get("hits") or []:
        videos = h.get("videos") or {}
        best = next(
            (
                videos[size]
                for size in ("large", "medium", "small")
                if (videos.get(size) or {}).get("url")
            ),
            None,
        )
        if best:
            out.append(
                Footage(
                    source="pixabay",
                    url=best["url"],
                    page=h.get("pageURL") or best["url"],
                    title=h.get("tags") or f"Pixabay {h.get('id')}",
                    thumbnail=best.get("thumbnail")
                    or (videos.get("medium") or {}).get("thumbnail"),
                    duration=h.get("duration"),
                    license="Pixabay Content License",
                    free=True,
                    author=h.get("user"),
                    vertical=_portrait(best.get("width"), best.get("height")),
                )
            )
    return out[:limit]


def _archive(query: str, limit: int, free_only: bool) -> list[Footage]:
    # Lucene: one field per wildcard term; '/' would open a regex, so it is escaped
    terms = " OR ".join(f"licenseurl:*{p.replace('/', r'\/')}*" for p in REUSABLE)
    licensed = f" AND ({terms})" if free_only else ""
    data = _get_json(
        "https://archive.org/advancedsearch.php",
        {
            "q": f"({query}) AND mediatype:movies{licensed}",
            "fl[]": ["identifier", "title", "licenseurl", "runtime", "creator"],
            "rows": limit,
            "output": "json",
        },
    )
    out = []
    for d in (data.get("response") or {}).get("docs") or []:
        page = f"https://archive.org/details/{d['identifier']}"
        license_url = d.get("licenseurl") or ""
        free = any(p in license_url for p in REUSABLE)
        creator = d.get("creator")
        out.append(
            Footage(
                source="archive",
                url=page,
                page=page,
                title=d.get("title") or d["identifier"],
                thumbnail=f"https://archive.org/services/img/{d['identifier']}",
                duration=_seconds(d.get("runtime")),
                license=license_url or "Archive.org (lisensi tidak dicantumkan)",
                free=free,
                author=creator[0] if isinstance(creator, list) else creator,
            )
        )
    return out


def _portrait(width: Any, height: Any) -> bool | None:
    if not (isinstance(width, int) and isinstance(height, int) and width and height):
        return None
    return height > width


def _seconds(runtime: Any) -> float | None:
    """Archive.org runtimes come as "1:02:03", "12:30", "95" or free text."""
    if not isinstance(runtime, str) or not re.fullmatch(r"\d+(:\d+){0,2}", runtime.strip()):
        return None
    total = 0
    for part in runtime.strip().split(":"):
        total = total * 60 + int(part)
    return float(total)


def _title_from_page(url: str | None) -> str | None:
    """Pexels pages are /video/<words>-<id>/; the API has no title."""
    match = re.search(r"/video/(.+)-\d+/?$", url or "")
    return match.group(1).replace("-", " ").capitalize() if match else None
