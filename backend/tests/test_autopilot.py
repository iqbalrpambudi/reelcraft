from datetime import UTC, datetime, timedelta

import pytest
from typer.testing import CliRunner

from reelcraft.ai import ideas
from reelcraft.cli import app
from reelcraft.core.errors import ReelcraftError
from reelcraft.core.secrets import encrypt
from reelcraft.pipeline import runner
from reelcraft.services import autopilot, discovery, niches, review
from reelcraft.services.discovery import DiscoverOut, FootageOut
from reelcraft.services.niches import NicheIn
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Account, Media, Post, Project, StepRun

# Local time, after the 12:00 production; in the future so scheduled posts stay valid
NOON = (datetime.now() + timedelta(days=30)).replace(hour=13, minute=0, second=0, microsecond=0)
NOON = NOON.astimezone()


def _footage(url: str, free: bool, vertical: bool | None = None) -> FootageOut:
    return FootageOut(
        source="pexels" if free else "youtube",
        url=url,
        page=url,
        title=url,
        thumbnail=None,
        duration=20,
        license="",
        free=free,
        author=None,
        vertical=vertical,
        imported=False,
    )


@pytest.fixture
def ai_and_search(monkeypatch):
    seen = {}

    async def suggest(model, niche, recent):
        seen["recent"], seen["niche"] = recent, niche
        return ideas.Idea(title=f"Ide {len(recent) + 1}", topic="Cara pandai besi", query="forge")

    monkeypatch.setattr(autopilot, "configured_model", lambda: None)
    monkeypatch.setattr(ideas, "suggest", suggest)
    results = [_footage(f"https://px/{i}", True) for i in range(4)]

    def search(*a, **k):
        seen["search"] = k
        return DiscoverOut(results=results, errors={})

    monkeypatch.setattr(discovery, "search", search)
    monkeypatch.setattr(autopilot, "_last_attempt", None)
    with session_scope() as s:
        settings.put(s, "autopilot", "on")
    return seen


def test_production_runs_once_per_window_and_stops_at_a_full_pool(ai_and_search, monkeypatch):
    monkeypatch.setattr(autopilot.time, "monotonic", lambda: 5.0)  # as on a machine just booted
    autopilot.tick(NOON.replace(hour=11))  # before the first production time
    with session_scope() as s:
        assert s.query(Project).count() == 0

    autopilot.tick(NOON)
    with session_scope() as s:
        (project,) = s.query(Project).all()
        assert (project.name, project.autopilot) == ("Ide 1", True)
        sources = [m.source for m in s.query(Media).order_by(Media.created_at)]
        # Only licensed footage is asked for; the first few as the search ranked them
        assert ai_and_search["search"]["free_only"] is True
        assert sources == [f"https://px/{i}" for i in range(autopilot.CLIPS)]
        assert s.get(StepRun, (project.id, "ingest")).status == "queued"

    monkeypatch.setattr(autopilot.time, "monotonic", lambda: 10_000.0)
    autopilot.tick(NOON + timedelta(hours=1))  # same window: already made
    autopilot.tick(NOON.replace(hour=18, minute=5))
    with session_scope() as s:
        assert s.query(Project).count() == 2
        settings.put(s, "autopilot_pool", "2")
    assert ai_and_search["recent"] == ["Ide 1"]
    monkeypatch.setattr(autopilot, "_last_attempt", None)
    autopilot.tick(NOON + timedelta(days=1))
    with session_scope() as s:
        assert s.query(Project).count() == 2  # pool of 2 is full


def test_no_footage_leaves_no_project(ai_and_search, monkeypatch):
    monkeypatch.setattr(
        discovery, "search", lambda *a, **k: DiscoverOut(results=[], errors={"pexels": "no key"})
    )
    with pytest.raises(ReelcraftError, match="no key"):
        autopilot.produce()
    with session_scope() as s:
        assert s.query(Project).count() == 0


def test_niches_take_turns_each_in_its_format(ai_and_search, monkeypatch):
    with session_scope() as s:
        [seeded] = niches.list_all(s)  # the migration's first niche, a reel one
        assert seeded.kind == "reel" and "kerajinan" in seeded.theme
        globe = niches.create(s, NicheIn(theme="Geografi aneh", kind="explainer", style="globe"))
        with pytest.raises(ReelcraftError, match="Tema"):
            niches.create(s, NicheIn(theme="x", kind="explainer", style="anime"))
        assert autopilot.status(s).next_niche == seeded.theme

    first, second, third = autopilot.produce(), autopilot.produce(), autopilot.produce()
    with session_scope() as s:
        made = [s.get(Project, pid) for pid in (first, second, third)]
        assert [p.niche_id for p in made] == [seeded.id, globe.id, seeded.id]
        explainer = made[1]
        assert (explainer.kind, explainer.template, explainer.autopilot) == (
            "explainer",
            "globe",
            True,
        )
        assert s.get(StepRun, (explainer.id, "storyboard")).status == "queued"
        assert not s.query(Media).filter_by(project_id=explainer.id).count()  # no footage
    # Ideas avoid the niche's own recent videos, not the other niche's
    assert (ai_and_search["niche"], ai_and_search["recent"]) == (seeded.theme, ["Ide 1"])

    with session_scope() as s:
        niches.delete(s, globe.id)
        assert s.get(Project, second).niche_id is None  # the video stays
        for n in niches.list_all(s):
            niches.delete(s, n.id)
        assert autopilot.status(s).next_niche is None
    with pytest.raises(ReelcraftError, match="niche"):
        autopilot.produce()


def _video(name: str, created: datetime, failed: bool = False) -> str:
    with session_scope() as s:
        project = Project(name=name, topic=f"tentang {name}", autopilot=True, created_at=created)
        s.add(project)
        s.flush()
        runner.ensure_runs(s, project.id)
        render = s.get(StepRun, (project.id, "render"))
        # Finished in the past even when `created` is a future test day: approvals come after it
        render.status = "failed" if failed else "done"
        render.finished_at = datetime.now(UTC) - timedelta(minutes=5)
        pid = project.id
    project_dir(pid).mkdir(parents=True, exist_ok=True)
    (project_dir(pid) / "render.mp4").write_bytes(b"v")
    return pid


def test_approved_videos_take_the_next_free_slots_on_connected_platforms():
    morning = NOON.replace(hour=10)
    first = _video("Satu", morning - timedelta(hours=2))
    second = _video("Dua", morning - timedelta(hours=1))
    broken = _video("Rusak", morning, failed=True)
    with session_scope() as s:
        settings.put(s, "autopilot", "on")
        settings.put(s, "autopilot_production", "")
        settings.put(s, "autopilot_platforms", "youtube, facebook")
        s.add(Account(platform="youtube", remote_id="UC", name="Ch", token=encrypt("r")))
        assert autopilot.status(s).platforms == ["youtube"]  # facebook is not connected

    autopilot.tick(morning)  # rendered, but nobody approved them yet
    with session_scope() as s:
        assert s.query(Post).count() == 0
        assert {i.project_id: i.state for i in autopilot.status(s).pool}[first] == "review"
        for pid in (first, second):
            review.approve(s, pid)

    autopilot.tick(morning)
    with session_scope() as s:
        posts = {p.project_id: p for p in s.query(Post)}
        assert set(posts) == {first, second}
        assert posts[first].publish_at == morning.replace(hour=17).astimezone(UTC)
        assert posts[second].publish_at == (morning + timedelta(days=1)).replace(hour=7).astimezone(
            UTC
        )
        assert (posts[first].platform, posts[first].description) == ("youtube", "tentang Satu")
        out = autopilot.status(s)
        assert [(i.project_id, i.state) for i in out.pool] == [(broken, "failed")]
        assert morning.replace(hour=17) not in out.free_slots

    autopilot.tick(morning + timedelta(minutes=1))  # nothing new to place
    with session_scope() as s:
        assert s.query(Post).count() == 2


def test_bad_settings_are_reported():
    with session_scope() as s:
        settings.put(s, "autopilot_slots", "7 pagi")
        with pytest.raises(ReelcraftError, match="bukan jam"):
            autopilot.config(s)


def test_cli_shows_status():
    out = CliRunner().invoke(app, ["autopilot"])
    assert out.exit_code == 0, out.output
    assert "Autopilot OFF" in out.output and "Pool 0/4" in out.output


def test_niches_api_and_cli():
    from fastapi.testclient import TestClient

    from reelcraft.api.app import create_app

    client = TestClient(create_app())
    made = client.post("/api/v1/niches", json={"theme": "Peta", "kind": "explainer"}).json()
    assert made["style"] == "geo-map"
    assert client.post("/api/v1/niches", json={"theme": " "}).status_code == 422
    changed = {"theme": "Peta dunia", "kind": "explainer", "style": "globe"}
    assert client.put(f"/api/v1/niches/{made['id']}", json=changed).json()["style"] == "globe"
    assert [n["theme"] for n in client.get("/api/v1/niches").json()][-1] == "Peta dunia"
    assert client.delete(f"/api/v1/niches/{made['id']}").status_code == 204
    assert client.delete(f"/api/v1/niches/{made['id']}").status_code == 404

    cli = CliRunner().invoke
    assert cli(app, ["niche", "add", "Sejarah kota", "--kind", "explainer"]).exit_code == 0
    listed = cli(app, ["niche", "list"]).output
    assert "Sejarah kota" in listed and "kerajinan" in listed
    with session_scope() as s:
        nid = niches.list_all(s)[-1].id
    assert cli(app, ["niche", "rm", nid[:6]]).exit_code == 0
    assert "Sejarah kota" not in cli(app, ["niche", "list"]).output


def test_the_old_niche_settings_become_the_first_niche(tmp_path):
    from alembic import command
    from sqlalchemy import create_engine, text

    from reelcraft.storage.db import alembic_config

    url = f"sqlite:///{tmp_path / 'old.db'}"
    command.upgrade(alembic_config(url), "298099810745")  # before niches
    engine = create_engine(url)
    with engine.begin() as c:
        for key, value in [("autopilot_niche", "Kereta api"), ("autopilot_kind", "explainer"),
                           ("autopilot_style", "globe"), ("autopilot", "on")]:  # fmt: skip
            c.execute(
                text("INSERT INTO settings VALUES (:k, :v, '2026-11-22')"), {"k": key, "v": value}
            )
    command.upgrade(alembic_config(url), "head")
    with engine.begin() as c:
        assert c.execute(text("SELECT theme, kind, style FROM niches")).all() == [
            ("Kereta api", "explainer", "globe")
        ]
        assert [k for (k,) in c.execute(text("SELECT key FROM settings"))] == ["autopilot"]


def test_review_lists_decisions_and_rejecting_remakes_the_video(monkeypatch):
    from fastapi.testclient import TestClient

    from reelcraft.api.app import create_app

    video = _video("Siap", NOON - timedelta(hours=3))
    broken = _video("Rusak", NOON - timedelta(hours=2), failed=True)
    with session_scope() as s:
        manual = Project(name="Manual", kind="explainer", topic="x")
        s.add(manual)
        s.flush()
        for run in runner.ensure_runs(s, manual.id):
            run.status = "done" if run.step in ("storyboard", "stills") else "pending"
        manual_id = manual.id
    client = TestClient(create_app())
    items = {i["project_id"]: i for i in client.get("/api/v1/review").json()}
    assert {pid: i["reason"] for pid, i in items.items()} == {
        video: "post",
        broken: "failed",
        manual_id: "stills",
    }
    assert items[broken]["step"] == "render"

    claimed = []
    monkeypatch.setattr(review.runner, "claim", lambda *a, **k: claimed.append(a))
    base = f"/api/v1/projects/{video}/review"
    assert client.post(f"{base}/reject", json={"note": " "}).status_code == 400
    assert client.post(f"{base}/reject", json={"note": "Hook lebih tajam"}).status_code == 202
    assert claimed == [(video, "script", None)]  # a reel's note goes to its script
    with session_scope() as s:
        assert s.get(Project, video).instructions == "Hook lebih tajam"

    assert client.post(f"{base}/approve").status_code == 204
    assert video not in {i["project_id"] for i in client.get("/api/v1/review").json()}
    with session_scope() as s:  # a newer render needs a new approval
        s.get(StepRun, (video, "render")).finished_at = datetime.now(UTC) + timedelta(minutes=1)
    assert video in {i["project_id"] for i in client.get("/api/v1/review").json()}

    out = CliRunner().invoke(app, ["review"])
    assert "siap tayang" in out.output and "Rusak" in out.output
