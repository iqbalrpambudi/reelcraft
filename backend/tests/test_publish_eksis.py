import json
from datetime import UTC, datetime

import httpx
import pytest

from reelcraft.core.errors import ReelcraftError
from reelcraft.publish import eksis
from reelcraft.services import publishing
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Project


def _mock(calls):
    def handle(req: httpx.Request) -> httpx.Response:
        calls.append((req.method, req.url.path))
        path = req.url.path
        if path == "/v1/media/uploads":
            data = {
                "mediaId": "m1",
                "method": "PUT",
                "uploadUrl": "https://s.test/u",
                "headers": {},
            }
            return httpx.Response(201, json={"data": data})
        if path == "/v1/media/m1/complete":
            return httpx.Response(200, json={"data": {"id": "m1"}})
        if path == "/v1/channels":
            return httpx.Response(200, json={"data": [{"id": "c1", "platform": "youtube"}]})
        if path == "/v1/posts":
            body = json.loads(req.content)
            assert body["mediaIds"] == ["m1"] and body["mode"] == "queue"
            assert body["targets"] == [{"channelId": "c1", "settings": {"title": "Judul"}}]
            assert "#fyp" in body["caption"]
            return httpx.Response(201, json={"data": {"id": "p1", "status": "draft"}})
        return httpx.Response(402, json={"error": {"message": "plan"}})

    return httpx.MockTransport(handle)


def test_client_uploads_then_creates_post():
    calls = []
    transport = _mock(calls)
    c = eksis.Eksis("k", transport)
    path = project_dir("x")
    path.mkdir(parents=True, exist_ok=True)
    video = path / "v.mp4"
    video.write_bytes(b"v")
    real = httpx.request
    httpx.request = lambda *a, **k: httpx.Response(200)  # the pre-signed PUT
    try:
        assert c.upload(video) == "m1"
    finally:
        httpx.request = real
    out = c.create_post("m1", "cap #fyp", ["c1"], "queue", None, "Judul")
    assert out["id"] == "p1"
    assert [p for _, p in calls] == [
        "/v1/media/uploads",
        "/v1/media/m1/complete",
        "/v1/channels",
        "/v1/posts",
    ]


def test_api_error_is_readable():
    with pytest.raises(ReelcraftError, match="REST API"):
        eksis.Eksis("k", _mock([])).status("p1")


def test_post_refuses_unapproved_video():
    with session_scope() as s:
        project = Project(name="a", topic="b")
        s.add(project)
        s.flush()
        with pytest.raises(ReelcraftError, match="Setujui"):
            publishing.post(s, project.id)


def test_schedule_needs_timezone():
    with session_scope() as s:
        project = Project(name="a", topic="b", approved_at=datetime.now(UTC))
        s.add(project)
        s.flush()
        settings.put(s, "eksis_api_key", "k")
        with pytest.raises(ReelcraftError, match="zona waktu"):
            publishing.post(s, project.id, "schedule", datetime(2027, 1, 1))
