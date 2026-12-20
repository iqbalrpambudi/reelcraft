from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from typer.testing import CliRunner

from reelcraft.api.app import create_app
from reelcraft.cli import app
from reelcraft.pipeline import runner
from reelcraft.services import review
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Project, StepRun


def _video(name: str, failed: bool = False) -> str:
    with session_scope() as s:
        project = Project(name=name, topic=f"tentang {name}")
        s.add(project)
        s.flush()
        runner.ensure_runs(s, project.id)
        render = s.get(StepRun, (project.id, "render"))
        render.status = "failed" if failed else "done"
        render.finished_at = datetime.now(UTC) - timedelta(minutes=5)
        pid = project.id
    project_dir(pid).mkdir(parents=True, exist_ok=True)
    (project_dir(pid) / "render.mp4").write_bytes(b"v")
    return pid


def test_review_lists_decisions_and_rejecting_remakes_the_video(monkeypatch):
    video = _video("Siap")
    broken = _video("Rusak", failed=True)
    client = TestClient(create_app())
    items = {i["project_id"]: i for i in client.get("/api/v1/review").json()}
    assert {pid: i["reason"] for pid, i in items.items()} == {video: "post", broken: "failed"}
    assert items[broken]["step"] == "render"

    claimed = []
    monkeypatch.setattr(review.runner, "claim", lambda *a, **k: claimed.append(a))
    base = f"/api/v1/projects/{video}/review"
    assert client.post(f"{base}/reject", json={"note": " "}).status_code == 400
    assert client.post(f"{base}/reject", json={"note": "Hook lebih tajam"}).status_code == 202
    assert claimed == [(video, "script", None)]  # the note goes to the script
    with session_scope() as s:
        assert s.get(Project, video).instructions == "Hook lebih tajam"

    assert client.post(f"{base}/approve").status_code == 204
    assert video not in {i["project_id"] for i in client.get("/api/v1/review").json()}
    with session_scope() as s:  # a newer render needs a new approval
        s.get(StepRun, (video, "render")).finished_at = datetime.now(UTC) + timedelta(minutes=1)
    assert video in {i["project_id"] for i in client.get("/api/v1/review").json()}

    out = CliRunner().invoke(app, ["review"])
    assert "siap tayang" in out.output and "Rusak" in out.output


def test_publish_text_is_written_from_the_script_and_kept(monkeypatch):
    from reelcraft.ai import publishing
    from reelcraft.services import publishing as service
    from reelcraft.storage import script

    pid = _video("kendi")
    client = TestClient(create_app())
    assert client.post(f"/api/v1/projects/{pid}/publish").status_code == 400  # no script yet
    assert client.get(f"/api/v1/projects/{pid}/publish").json() is None

    script.save(pid, script.Script("Kendi", ["Banyak yang mengira ini mudah."]))

    async def fake(model, topic, narration, lang):
        assert "Banyak yang mengira" in narration
        return publishing.Post(titles=["a", "b", "c"], caption="cap", hashtags=["fyp"])

    monkeypatch.setattr(service, "llm_model", lambda: None)
    monkeypatch.setattr(publishing, "write", fake)
    made = client.post(f"/api/v1/projects/{pid}/publish").json()
    assert made["hashtags"] == ["fyp"]
    assert client.get(f"/api/v1/projects/{pid}/publish").json() == made


def test_publish_hashtags_are_cleaned(monkeypatch):
    import asyncio

    from reelcraft.ai import publishing

    class Out:
        output = publishing.Post(titles=["t"], caption="c", hashtags=["#FYP", "fyp", "Fakta Unik"])

    class Fake:
        def __init__(self, *a, **k): ...
        async def run(self, prompt):
            return Out

    monkeypatch.setattr(publishing, "Agent", Fake)
    post = asyncio.run(publishing.write(None, "x", "y"))  # type: ignore[arg-type]
    assert post.hashtags == ["fyp", "faktaunik"]
