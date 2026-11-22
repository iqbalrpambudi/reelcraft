import json
import os
import subprocess
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from reelcraft.api.app import create_app
from reelcraft.pipeline import runner, worker
from reelcraft.pipeline.context import Cancelled
from reelcraft.pipeline.steps import explainer
from reelcraft.pipeline.steps.render import OUTPUT
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Project, StepRun

# Stand-ins for the engine's CLIs: same files written, same output shape, no Claude or credits
FAKE_CLAUDE = """
import json, pathlib, re, sys
prompt = sys.argv[sys.argv.index("-p") + 1]
slug = re.search(r"`(rc-[0-9a-f]+)`", prompt).group(1)
pathlib.Path("prompts.log").open("a").write(prompt + "\\n---\\n")
pathlib.Path("model.log").write_text(sys.argv[sys.argv.index("--model") + 1])
pathlib.Path("args.log").write_text("\\n".join(sys.argv[1:]))
board = pathlib.Path("projects", slug, "storyboard.json")
board.parent.mkdir(parents=True, exist_ok=True)
narration = "Direvisi." if prompt.startswith("Revise") else "Halo dunia."
board.write_text(json.dumps({"scenes": [{"id": "s01-hook", "narration": narration}]}))
if "ESCAPE" in __import__("os").environ:  # an agent that wanders into the engine's code
    pathlib.Path("src").mkdir(exist_ok=True)
    pathlib.Path("src", "x.ts").write_text("oops")
tool = {"type": "tool_use", "name": "Write", "input": {"file_path": str(board)}}
print(json.dumps({"type": "assistant", "message": {"content": [tool]}}))
print(json.dumps({"type": "result", "is_error": False, "result": "Storyboard siap."}))
"""
FAKE_PNPM = """
import pathlib, sys
command, slug = sys.argv[2], sys.argv[3]
pathlib.Path("pnpm.log").open("a").write(command + "\\n")
if command == "stills":
    stills = pathlib.Path("public", "projects", slug, "stills")
    stills.mkdir(parents=True, exist_ok=True)
    for name in ("s01-hook-1.png", "contact-sheet.png"):
        (stills / name).write_bytes(b"png")
if command == "render":
    pathlib.Path("out").mkdir(exist_ok=True)
    pathlib.Path("out", slug + ".mp4").write_bytes(b"mp4")
"""


@pytest.fixture
def engine(tmp_path, monkeypatch) -> Path:
    root, bin_dir = tmp_path / "claude-video", tmp_path / "bin"
    root.mkdir()
    bin_dir.mkdir()
    (root / "package.json").write_text('{"name": "claude-video"}')
    for name, code in (("claude", FAKE_CLAUDE), ("pnpm", FAKE_PNPM)):
        tool = bin_dir / name
        tool.write_text(f"#!{sys.executable}\n{code}")
        tool.chmod(0o755)
    monkeypatch.setenv("PATH", f"{bin_dir}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("CLAUDE_VIDEO_HOME", str(root))
    return root


def test_explainer_from_topic_to_render(engine):
    client = TestClient(create_app())
    pid = client.post("/api/v1/projects", json={"name": "globe", "kind": "explainer"}).json()["id"]
    base = f"/api/v1/projects/{pid}"
    assert client.patch(base, json={"template": "kraft-warm"}).status_code == 200
    assert client.patch(base, json={"template": "listicle"}).status_code == 400  # a reel preset
    client.patch(base, json={"topic": "Negara yang memindahkan ibu kota", "template": "globe"})
    steps = [s["step"] for s in client.get(f"{base}/steps").json()]
    assert steps == ["storyboard", "stills", "voice", "render"]

    # A plain run stops before voice: it spends credits and needs the user's approval
    client.post(f"{base}/run", json={})
    assert worker.run_next()
    status = {s["step"]: s for s in client.get(f"{base}/steps").json()}
    assert status["stills"]["status"] == "done"
    assert status["voice"]["status"] == "failed" and "disetujui" in status["voice"]["error"]
    assert "tts" not in (engine / "pnpm.log").read_text()
    assert "3D globe" in (engine / "prompts.log").read_text()
    assert (engine / "model.log").read_text() == "opus"

    view = client.get(f"{base}/explainer").json()
    assert view["scenes"] == [{"id": "s01-hook", "narration": "Halo dunia."}]
    assert view["stills"] == ["stills/contact-sheet.png", "stills/s01-hook-1.png"]
    assert view["notes"] == "Storyboard siap." and not view["approved"]

    assert client.post(f"{base}/explainer/approve").status_code == 202
    assert worker.run_next()
    assert all(s["status"] == "done" for s in client.get(f"{base}/steps").json())
    assert (project_dir(pid) / OUTPUT).read_bytes() == b"mp4"
    assert client.get(f"{base}/explainer").json()["approved"]

    # Feedback goes to Claude as a revision; the changed storyboard needs a new approval
    assert client.post(f"{base}/explainer/revise", json={"note": " "}).status_code == 400
    client.post(f"{base}/explainer/revise", json={"note": "Hook lebih pendek"})
    assert client.get(f"{base}/explainer").json()["revision"] == "Hook lebih pendek"
    assert worker.run_next()
    view = client.get(f"{base}/explainer").json()
    assert view["scenes"][0]["narration"] == "Direvisi."
    assert not view["approved"] and view["revision"] is None
    assert "Hook lebih pendek" in (engine / "prompts.log").read_text().split("---")[-2]
    status = {s["step"]: s["status"] for s in client.get(f"{base}/steps").json()}
    assert status == {
        "storyboard": "done",
        "stills": "done",
        "voice": "pending",
        "render": "pending",
    }


def test_storyboard_agent_is_scoped_to_its_project(engine, monkeypatch):
    (engine / ".gitignore").write_text("*.log\n")
    subprocess.run(["git", "init", "-q"], cwd=engine, check=True)
    with session_scope() as s:
        project = Project(name="g", kind="explainer", topic="Apa saja")
        s.add(project)
        s.flush()
        pid = project.id
    assert runner.run(pid, "storyboard", "storyboard") == "done"  # stays in projects/rc-…/
    args = (engine / "args.log").read_text().split("\n")
    name = explainer.slug(pid)
    assert f"Edit(/{engine}/projects/{name}/**)" in args and "Edit" not in args
    assert "acceptEdits" not in args and f"Bash(pnpm validate {name})" in args

    monkeypatch.setenv("ESCAPE", "1")
    assert runner.run(pid, "storyboard", "storyboard") == "failed"
    with session_scope() as s:
        error = s.get(StepRun, (pid, "storyboard")).error
    assert "src/x.ts" in error
    assert (engine / "src" / "x.ts").is_file()  # reported, not reverted


def test_autopilot_explainer_runs_through_without_approval(engine):
    with session_scope() as s:
        project = Project(name="auto", kind="explainer", topic="Apa saja", autopilot=True)
        s.add(project)
        s.flush()
        pid = project.id
    assert runner.run(pid) == "done"  # nobody approves Autopilot videos; the pool caps it
    assert "tts" in (engine / "pnpm.log").read_text()
    assert (project_dir(pid) / OUTPUT).is_file()


def test_the_bundled_engine_is_the_default(monkeypatch):
    monkeypatch.delenv("CLAUDE_VIDEO_HOME", raising=False)
    assert explainer.engine() == explainer.BUNDLED
    assert explainer.BUNDLED.parent.joinpath("pyproject.toml").is_file()  # the repo root


def test_explainer_needs_the_engine(tmp_path, monkeypatch):
    monkeypatch.delenv("CLAUDE_VIDEO_HOME", raising=False)
    monkeypatch.setattr(explainer, "BUNDLED", tmp_path / "missing")  # as in an installed wheel
    client = TestClient(create_app())
    pid = client.post("/api/v1/projects", json={"name": "x", "kind": "explainer"}).json()["id"]
    base = f"/api/v1/projects/{pid}"
    client.patch(base, json={"topic": "Apa saja"})
    client.post(f"{base}/run", json={})
    assert worker.run_next()
    [first, *_] = client.get(f"{base}/steps").json()
    assert first["status"] == "failed" and "claude-video" in first["error"]
    assert client.get(f"/api/v1/projects/{_reel(client)}/explainer").status_code == 400


def _reel(client: TestClient) -> str:
    return client.post("/api/v1/projects", json={"name": "reel"}).json()["id"]


def test_reel_projects_keep_their_pipeline():
    client = TestClient(create_app())
    steps = [s["step"] for s in client.get(f"/api/v1/projects/{_reel(client)}/steps").json()]
    assert steps[0] == "ingest" and "storyboard" not in steps
    assert json.loads(client.get("/api/v1/explainer-styles").text)["globe"]


def test_cancel_kills_a_silent_command(tmp_path, monkeypatch):
    class Ctx:
        def progress(self, percent: int, message: str) -> None:
            raise Cancelled

    monkeypatch.setattr(explainer, "WATCH_SECONDS", 0.05)
    began = time.monotonic()
    with pytest.raises(Cancelled):
        explainer._run(Ctx(), ["sleep", "30"], tmp_path, explainer._say(10, "diam"))  # pyright: ignore[reportArgumentType]
    assert time.monotonic() - began < 5
