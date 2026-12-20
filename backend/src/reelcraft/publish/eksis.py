"""eksis REST client (https://docs.eksis.io): upload a video, create a post, read its status."""

from pathlib import Path
from typing import Any

import httpx

from reelcraft.core.errors import ReelcraftError

BASE = "https://api.eksis.io/v1"


class Eksis:
    def __init__(self, api_key: str, transport: httpx.BaseTransport | None = None):
        self.http = httpx.Client(
            base_url=BASE,
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=120,
            transport=transport,
        )

    def _send(self, method: str, url: str, **kw) -> Any:
        try:
            r = self.http.request(method, url, **kw)
        except httpx.HTTPError as e:
            raise ReelcraftError(f"eksis tidak terjangkau: {e}") from e
        if r.is_error:
            try:
                detail = r.json()["error"]["message"]
            except (ValueError, KeyError, TypeError):
                detail = r.text[:200]
            if r.status_code == 402:
                detail = "plan eksis belum mencakup REST API (Free hanya MCP)"
            raise ReelcraftError(f"eksis {r.status_code}: {detail}")
        return r.json().get("data", {})

    def upload(self, path: Path, mime: str = "video/mp4") -> str:
        """Two steps: reserve a media id with a pre-signed URL, PUT the bytes, then complete."""
        start = self._send(
            "POST",
            "/media/uploads",
            json={"filename": path.name, "mime": mime, "size": path.stat().st_size},
        )
        with path.open("rb") as f:
            put = httpx.request(
                start.get("method", "PUT"),
                start["uploadUrl"],
                headers=start.get("headers") or {},
                content=f,
                timeout=600,
            )
        if put.is_error:
            raise ReelcraftError(f"Unggah ke penyimpanan eksis gagal ({put.status_code})")
        self._send("POST", f"/media/{start['mediaId']}/complete")
        return start["mediaId"]

    def platforms(self) -> dict[str, str]:
        """Channel id to platform name, to give each platform the settings it accepts."""
        data = self._send("GET", "/channels")
        return {c["id"]: c["platform"] for c in data} if isinstance(data, list) else {}

    def create_post(
        self,
        media_id: str,
        caption: str,
        channels: list[str],
        mode: str,
        scheduled_at: str | None,
        title: str = "",
    ) -> dict:
        kinds = self.platforms() if title else {}
        targets = []
        for c in channels:
            target: dict = {"channelId": c}
            if kinds.get(c) == "youtube":  # YouTube needs a title before it can go out
                target["settings"] = {"title": title}
            targets.append(target)
        body = {"caption": caption, "mediaIds": [media_id], "targets": targets, "mode": mode}
        if scheduled_at:
            body["scheduledAt"] = scheduled_at
        return self._send("POST", "/posts", json=body)

    def status(self, post_id: str) -> dict:
        return self._send("GET", f"/posts/{post_id}")
