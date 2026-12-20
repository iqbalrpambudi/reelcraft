from fastapi.testclient import TestClient

from reelcraft.api.app import create_app
from reelcraft.core.errors import ReelcraftError
from reelcraft.media import discover
from reelcraft.services import finder, projects
from reelcraft.services.finder import SourceIn
from reelcraft.services.projects import ProjectCreate
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Footage, Media

BILI = [f"http://www.bilibili.com/video/av{n}" for n in range(1, 31)]


class Fake:
    """Stands in for yt-dlp: a result list per source, and a record of every video opened."""

    def __init__(self, monkeypatch, urls=BILI, broken=(), throttle=()):
        self.opened: list[str] = []
        self.urls, self.broken, self.throttle = urls, set(broken), set(throttle)
        monkeypatch.setattr(discover, "listing", self.listing)
        monkeypatch.setattr(discover, "probe", self.probe)
        monkeypatch.setattr(finder, "PROBE_GAP", 0)

    def listing(self, platform, target, start, count):
        return [
            {"url": u, "title": None, "duration": None} for u in self.urls[start : start + count]
        ]

    def probe(self, url):
        self.opened.append(url)
        if url in self.throttle:
            raise ReelcraftError("HTTP Error 412: Precondition Failed")
        if url in self.broken:
            raise ReelcraftError("video dihapus")
        return {
            "url": url,
            "title": f"judul {url[-2:]}",
            "duration": 60,
            "width": 1080,
            "height": 1920,
        }


def _source():
    with session_scope() as s:
        return finder.add_source(s, SourceIn(platform="bilibili", target="竹编")).id


def _statuses():
    with session_scope() as s:
        return {f.url: f.status for f in s.query(Footage)}


def test_marked_videos_are_never_opened_or_offered_again(monkeypatch):
    fake = Fake(monkeypatch)
    sid = _source()
    finder.search(sid, wait=True)
    with session_scope() as s:
        first = finder.list_footage(s, "new")
        assert len(first) == 20 and finder.sources(s)[0].cursor == 20  # one round of 20
        finder.mark(s, [f.id for f in first[:5]], "candidate")
        finder.mark(s, [f.id for f in first[5:12]], "rejected")

    finder.search(sid, wait=True)
    assert len(fake.opened) == len(set(fake.opened)) == 30  # nothing opened twice
    with session_scope() as s:
        assert finder.sources(s)[0].cursor == 30
        assert len(finder.list_footage(s, "new")) == 30 - 12
        assert len(finder.list_footage(s, "candidate")) == 5
    finder.search(sid, wait=True)  # nothing left
    assert finder.status().message == "Tidak ada hasil lagi."


def test_a_broken_video_is_recorded_and_the_rest_go_on(monkeypatch):
    Fake(monkeypatch, urls=BILI[:3], broken=[BILI[1]])
    finder.search(_source(), wait=True)
    assert _statuses() == {BILI[0]: "new", BILI[1]: "error", BILI[2]: "new"}
    with session_scope() as s:
        assert finder.list_footage(s, "error")[0].error == "video dihapus"


def test_a_throttled_search_stops_and_resumes_where_it_stopped(monkeypatch):
    fake = Fake(monkeypatch, urls=BILI[:5], throttle=[BILI[2]])
    sid = _source()
    finder.search(sid, wait=True)
    assert "menolak" in finder.status().message
    assert set(_statuses()) == set(BILI[:2])  # the refused video is not stored as an error
    with session_scope() as s:
        assert finder.sources(s)[0].cursor == 2
    fake.throttle.clear()
    finder.search(sid, wait=True)
    assert set(_statuses()) == set(BILI[:5])


def test_tiktok_accounts_use_the_listing_without_opening_videos(monkeypatch):
    url = "https://www.tiktok.com/@craftstudio52/video/1"
    fake = Fake(monkeypatch, urls=[url])
    monkeypatch.setattr(
        discover,
        "listing",
        lambda *a: [{"url": url, "title": "Full Process", "duration": 176, "uploader": "c"}],
    )
    with session_scope() as s:
        sid = finder.add_source(s, SourceIn(platform="tiktok", target="@craftstudio52")).id
        assert finder.sources(s)[0].target == "https://www.tiktok.com/@craftstudio52"
    finder.search(sid, wait=True)
    assert fake.opened == [] and _statuses() == {url: "new"}


def test_paid_courses_are_skipped(monkeypatch):
    Fake(monkeypatch, urls=["https://www.bilibili.com/cheese/play/ss1?x=1", BILI[0]])
    finder.search(_source(), wait=True)
    assert set(_statuses()) == {BILI[0]}


def test_urls_are_deduplicated_by_their_key(monkeypatch):
    fake = Fake(monkeypatch)
    finder.add_urls(["https://www.tiktok.com/@a/video/1?lang=en"], wait=True)
    finder.add_urls(["http://tiktok.com/@a/video/1/", " "], wait=True)  # same video again
    assert len(fake.opened) == 1 and len(_statuses()) == 1
    assert (
        finder.key_of("https://www.bilibili.com/video/BV1x?p=2&spm=x")
        == "bilibili.com/video/BV1x?p=2"
    )
    assert finder.key_of("http://www.bilibili.com/video/BV1x?p=1") != finder.key_of(
        "http://www.bilibili.com/video/BV1x?p=2"
    )


def test_only_one_search_runs_at_a_time(monkeypatch):
    Fake(monkeypatch)
    sid = _source()
    assert finder._lock.acquire(blocking=False)
    try:
        try:
            finder.search(sid)
            raise AssertionError("the second search should be refused")
        except ReelcraftError as e:
            assert "sedang berjalan" in str(e)
    finally:
        finder._lock.release()


def test_api_marks_and_sends_candidates_to_a_project(monkeypatch):
    Fake(monkeypatch, urls=BILI[:3])
    client = TestClient(create_app())
    made = client.post("/api/v1/finder/sources", json={"platform": "bilibili", "target": "竹编"})
    assert made.status_code == 201
    assert (
        client.post(
            "/api/v1/finder/sources", json={"platform": "bilibili", "target": "竹编"}
        ).json()["id"]
        == made.json()["id"]
    )  # the same source twice is one
    finder.search(made.json()["id"], wait=True)
    rows = client.get("/api/v1/finder/footage", params={"status": "new"}).json()
    assert {r["title"] for r in rows} == {"judul v1", "judul v2", "judul v3"}
    ids = [r["id"] for r in rows]
    assert client.patch(
        "/api/v1/finder/footage", json={"ids": ids[:2], "status": "candidate"}
    ).json() == {"updated": 2}
    assert len(client.get("/api/v1/finder/footage", params={"status": "candidate"}).json()) == 2

    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
    sent = client.post("/api/v1/finder/send", json={"project_id": pid, "ids": ids[:2]})
    assert sent.json() == {"added": 2}
    with session_scope() as s:
        assert {m.source for m in s.query(Media)} == {r["url"] for r in rows[:2]}
    assert (
        client.post("/api/v1/finder/send", json={"project_id": "nope", "ids": ids}).status_code
        == 404
    )


def test_a_refused_listing_leaves_the_cursor_alone(monkeypatch):
    Fake(monkeypatch)

    def refuse(*a):
        raise ReelcraftError(
            "Unable to download JSON metadata: HTTP Error 412: Precondition Failed"
        )

    monkeypatch.setattr(discover, "listing", refuse)
    sid = _source()
    finder.search(sid, wait=True)
    assert finder.status().message == "Bilibili menolak (terlalu cepat); coba lagi nanti."
    with session_scope() as s:
        assert finder.sources(s)[0].cursor == 0


def test_preview_serves_a_downloaded_copy(monkeypatch, tmp_path):
    from reelcraft.media import download

    clip = tmp_path / "x.mp4"
    clip.write_bytes(b"video")
    monkeypatch.setattr(download, "preview", lambda url, dest: clip)
    with session_scope() as s:
        s.add(
            Footage(id="f1", key="k1", url="https://www.tiktok.com/@a/video/1", platform="tiktok")
        )
    client = TestClient(create_app())
    assert client.get("/api/v1/finder/footage/f1/preview").content == b"video"
    assert client.get("/api/v1/finder/footage/nope/preview").status_code == 404
