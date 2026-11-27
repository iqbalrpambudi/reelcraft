import io
import json
import os
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from typer.testing import CliRunner

from reelcraft.api.app import create_app
from reelcraft.cli import app
from reelcraft.core.config import get_settings
from reelcraft.media.probe import VideoInfo
from reelcraft.media.transcribe import Word
from reelcraft.pipeline import qc as gates
from reelcraft.pipeline import runner, worker
from reelcraft.pipeline.qc import render as render_gate
from reelcraft.pipeline.steps.anicraft import engine as anicraft
from reelcraft.pipeline.steps.anicraft import storyboard
from reelcraft.pipeline.steps.explainer import voice as voice_step
from reelcraft.pipeline.steps.render import OUTPUT
from reelcraft.services import niches
from reelcraft.services.niches import NicheIn
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Project, StepRun

# Fake Anicraft MCP stdio server that records calls and writes valid PNG/MP4 files.
FAKE_MCP = """
import json, pathlib, sys
import cv2, numpy as np

log = pathlib.Path(sys.argv[1])
layer_seq = 10

def handle_cmd(cmd, params):
    global layer_seq
    log.open("a").write(json.dumps({"command": cmd, "params": params}) + "\\n")
    if cmd == "file.import":
        layer_seq += 1
        return {"layer": layer_seq, "elements": 1}
    if cmd == "file.import_to_library":
        return {"sound": 99}
    if cmd == "motion.info":
        return {"layer": params["layer"], "position": [540.0, 960.0], "frames": 150}
    if cmd == "file.export_png":
        dest = pathlib.Path(params["path"])
        if dest.exists() and not params.get("confirm"):  # like Anicraft: no silent overwrite
            raise ValueError(f"file.export_png: Replace existing file? {dest} already exists.")
        dest.parent.mkdir(parents=True, exist_ok=True)
        img = np.full((192, 108, 3), 64, dtype=np.uint8)
        cv2.imwrite(str(dest), img)
        return {"written": str(dest)}
    if cmd == "file.export_video":
        dest = pathlib.Path(params["path"])
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(b"mp4-anicraft")
        return {"written": str(dest), "audio": params.get("audio", False)}
    if cmd == "file.save_as":
        dest = pathlib.Path(params["path"])
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text("{}")
        return {"saved": str(dest)}
    return {"ok": True}

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    req = json.loads(line)
    method = req.get("method")
    if "id" not in req:
        continue
    if method == "initialize":
        result = {"protocolVersion": "2024-11-05", "capabilities": {}}
    elif method == "tools/call":
        name = req["params"]["name"]
        args = req["params"].get("arguments") or {}
        if name == "anicraft_run":
            payload = {"result": handle_cmd(args["command"], args.get("params") or {})}
        elif name == "anicraft_run_script":
            payload = {"results": []}
            for i, s in enumerate(args["steps"]):
                try:
                    payload["results"].append(handle_cmd(s["command"], s.get("params") or {}))
                except ValueError as e:
                    payload = {"error": str(e), "failed_step": i}
                    break
        else:
            payload = {}
        text = [{"type": "text", "text": json.dumps(payload)}]
        result = {"content": text, "isError": "error" in payload}
    else:
        result = {}
    sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": req["id"], "result": result}) + "\\n")
    sys.stdout.flush()
"""

FAKE_CLAUDE = """
import json, pathlib, re, subprocess, sys

prompt = sys.argv[sys.argv.index("-p") + 1]
slug = re.search(r"`(rc-[0-9a-f]+)`", prompt).group(1)
pathlib.Path("prompts.log").open("a").write(prompt + "\\n---\\n")
folder = pathlib.Path("projects", slug)
folder.mkdir(parents=True, exist_ok=True)
narration = (
    "Kota bergerak cepat setiap hari ya."
    if prompt.startswith("Revise")
    else "Halo kota kita hari ini ya."
)
(folder / "brief.md").write_text("# Brief\\nSumber: https://example.com/kota\\n")
(folder / "storyboard.json").write_text(json.dumps({
    "title": "Kota Kita",
    "style": "2d-flat",
    "fps": 30,
    "width": 1080,
    "height": 1920,
    "scenes": [
        {
            "id": "s01-hook",
            "duration": 4.0,
            "narration": narration,
            "subtitles": [{"lines": [narration[:28]], "share": 1.0}],
            "sfx": []
        },
        {
            "id": "s02-end",
            "duration": 3.0,
            "narration": "Terima kasih sudah menonton video ini.",
            "subtitles": [{"lines": ["Terima kasih sudah", "menonton video ini."], "share": 1.0}],
            "sfx": []
        }
    ]
}))
(folder / "build.py").write_text('''
from kit import flat2d as k

def build(ctx):
    b = ctx.builder
    for idx, sc in enumerate(ctx.storyboard["scenes"]):
        frames = ctx.scene_frames(sc["id"])
        b.begin_scene(sc["id"], frames)
        sky = k.save_svg(ctx.assets_dir, f"{sc['id']}_sky", k.rect(0, 0, k.W, k.H, "#1E3A8A"))
        clouds_svg, _ = k.cloud_strip()
        clouds = k.save_svg(ctx.assets_dir, f"{sc['id']}_clouds", clouds_svg)
        sub_svg = k.subtitle_pill(sc["subtitles"][0]["lines"])
        sub = k.save_svg(ctx.assets_dir, f"{sc['id']}_sub", sub_svg)
        layers = b.import_svgs([sky, clouds, sub])
        b.extend_scene(frames, layers)
        centers = b.create_tweens([layers[1], layers[2]])
        cx, _ = centers[layers[1]]
        steps = [
            {
                "command": "motion.set_key",
                "params": {"frame": 0, "layer": layers[1], "property": "x", "value": cx},
            },
            {
                "command": "motion.set_key",
                "params": {
                    "frame": frames - 1,
                    "layer": layers[1],
                    "property": "x",
                    "value": cx - 200,
                },
            },
        ]
        steps.extend(b.fade_window_steps(layers[2], 0, frames - 1))
        steps.extend(b.camera_zoom_steps(frames))
        b.run_steps(steps)
''')
if "ESCAPE" in __import__("os").environ:
    pathlib.Path("kit", "oops.py").write_text("oops")
else:
    subprocess.run([sys.executable, "scripts/cli.py", "validate", slug], check=True)
    subprocess.run([sys.executable, "scripts/cli.py", "stills", slug], check=True)
tool_in = {"file_path": str(folder / "storyboard.json")}
tool = {"type": "tool_use", "name": "Write", "input": tool_in}
print(json.dumps({"type": "assistant", "message": {"content": [tool]}}))
print(json.dumps({"type": "result", "is_error": False, "result": "Storyboard Anicraft siap."}))
"""

RATE = 24_000


def _speech(*parts: tuple[str, float]) -> bytes:
    t = [np.sin(np.arange(round(s * RATE)) * 0.06) * (0.3 if kind else 0) for kind, s in parts]
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.concatenate(t) * 32767).astype(np.int16).tobytes())
    return out.getvalue()


@pytest.fixture
def anicraft_voice(monkeypatch):
    calls: dict[str, object] = {"heard": [], "takes": []}

    def synthesize(text: str) -> bytes:
        calls["takes"].append(text)  # pyright: ignore[reportAttributeAccessIssue]
        sentences = text.split("\n\n")
        parts: list[tuple[str, float]] = []
        heard: list[Word] = []
        cursor = 0.0
        for sentence in sentences:
            words = sentence.split()
            for w in words:
                parts.append(("say", 0.25))
                heard.append(Word(w, cursor, cursor + 0.25))
                cursor += 0.25
            parts.append(("", 0.3))
            cursor += 0.3
        calls["heard"] = heard
        return _speech(*parts)

    monkeypatch.setattr(voice_step, "synthesize", synthesize)
    monkeypatch.setattr(voice_step, "transcribe", lambda audio, model, report: calls["heard"])
    monkeypatch.setattr(render_gate, "probe", lambda path: VideoInfo(30.0, 1080, 1920, 30.0))
    monkeypatch.setattr(render_gate.listen, "check", lambda path, speech: [])
    return calls


@pytest.fixture
def anicraft_env(tmp_path, monkeypatch, anicraft_voice) -> Path:
    root = tmp_path / "engines" / "anicraft"
    shutil.copytree(anicraft.BUNDLED / "kit", root / "kit")
    shutil.copytree(anicraft.BUNDLED / "scripts", root / "scripts")
    (root / "projects").mkdir()
    skill = tmp_path / ".claude" / "skills" / "anicraft-video"
    skill.mkdir(parents=True)
    (skill / "SKILL.md").write_text("anicraft workflow")

    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    claude = bin_dir / "claude"
    claude.write_text(f"#!{sys.executable}\n{FAKE_CLAUDE}")
    claude.chmod(0o755)

    mcp_script = tmp_path / "fake_mcp.py"
    mcp_script.write_text(FAKE_MCP)
    mcp_log = tmp_path / "mcp.log"

    monkeypatch.setenv("PATH", f"{bin_dir}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("ANICRAFT_HOME", str(root))
    monkeypatch.setenv("ANICRAFT_COMMAND", f"{sys.executable} {mcp_script} {mcp_log}")
    monkeypatch.setenv("REELCRAFT_AI_MODEL", "claude-code:opus")
    get_settings.cache_clear()
    return root


def test_anicraft_from_topic_to_render_and_revise(anicraft_env):
    client = TestClient(create_app())
    themes = {t["key"]: t for t in client.get("/api/v1/explainer-themes").json()}
    assert themes["2d-flat"]["engine"] == "anicraft" and themes["2d-flat"]["dimension"] == "2d"

    created = client.post("/api/v1/projects", json={"name": "Kota", "kind": "explainer"})
    assert created.status_code == 201
    pid = created.json()["id"]
    base = f"/api/v1/projects/{pid}"

    assert client.patch(base, json={"template": "bukan-tema"}).status_code == 400
    assert client.patch(base, json={"template": "2d-flat"}).status_code == 200
    assert client.patch(base, json={"topic": "Suasana kota sore hari"}).status_code == 200
    assert [s["step"] for s in client.get(f"{base}/steps").json()] == [
        "storyboard",
        "stills",
        "voice",
        "render",
    ]

    # Stops at stills checkpoint before approval
    client.post(f"{base}/run", json={})
    assert worker.run_next()
    status = {s["step"]: s["status"] for s in client.get(f"{base}/steps").json()}
    assert status == {
        "storyboard": "done",
        "stills": "done",
        "voice": "pending",
        "render": "pending",
    }
    assert "2d-flat" in (anicraft_env / "prompts.log").read_text()

    # Stills view and review queue work seamlessly
    view = client.get(f"{base}/explainer").json()
    assert view["scenes"][0]["id"] == "s01-hook"
    assert view["stills"] == [
        "stills/contact-sheet.png",
        "stills/s01-hook.png",
        "stills/s02-end.png",
    ]
    assert not view["approved"]
    review_items = client.get("/api/v1/review").json()
    assert [i["reason"] for i in review_items if i["project_id"] == pid] == ["stills"]

    # Approve -> Gemini voice + Anicraft render with audio=True
    assert client.post(f"{base}/explainer/approve").status_code == 202
    assert worker.run_next()
    assert all(s["status"] == "done" for s in client.get(f"{base}/steps").json())
    assert (project_dir(pid) / OUTPUT).read_bytes() == b"mp4-anicraft"
    props = json.loads((project_dir(pid) / anicraft.PROPS).read_text())
    assert props["engine"] == "anicraft" and len(props["narrationIntervals"]) == 2
    mcp_lines = (anicraft_env.parents[1] / "mcp.log").read_text().splitlines()
    mcp_calls = [json.loads(line) for line in mcp_lines]
    export_calls = [c for c in mcp_calls if c["command"] == "file.export_video"]
    assert export_calls[-1]["params"]["audio"] is True

    # QC gates cover stills + render
    reports = client.get(f"{base}/qc").json()
    assert set(reports) == {"stills", "render"}
    assert gates.run("script", project_dir(pid), kind="explainer") is None

    # Revise clears approval and regenerates storyboard + stills
    client.post(f"{base}/explainer/revise", json={"note": "Tambah animasi burung"})
    assert worker.run_next()
    revised = client.get(f"{base}/explainer").json()
    assert "Kota bergerak" in revised["scenes"][0]["narration"]
    assert not revised["approved"]
    # the agent's stills and then the step's own replace the first ones
    status = {s["step"]: s["status"] for s in client.get(f"{base}/steps").json()}
    assert status["storyboard"] == status["stills"] == "done"


def test_anicraft_agent_scoped_to_project(anicraft_env, monkeypatch):
    (anicraft_env / ".gitignore").write_text("*.log\nprojects/\npublic/\nout/\n")
    subprocess.run(["git", "init", "-q"], cwd=anicraft_env, check=True)
    with session_scope() as s:
        project = Project(name="a", kind="explainer", template="2d-flat", topic="Kota")
        s.add(project)
        s.flush()
        pid = project.id
    assert runner.run(pid, "storyboard", "storyboard") == "done"

    monkeypatch.setenv("ESCAPE", "1")
    assert runner.run(pid, "storyboard", "storyboard") == "failed"
    with session_scope() as s:
        error = s.get(StepRun, (pid, "storyboard")).error or ""
    assert "kit/oops.py" in error


def test_anicraft_autopilot_niche_and_cli(anicraft_env):
    with session_scope() as s:
        with pytest.raises(Exception, match="Tema tidak dikenal"):
            niches.create(s, NicheIn(theme="X", kind="explainer", style="anicraft"))
        n = niches.create(s, NicheIn(theme="Transportasi kota", kind="explainer", style="2d-flat"))
        assert n.kind == "explainer" and n.style == "2d-flat"
        project = Project(
            name="Auto Anicraft",
            kind="explainer",
            template="2d-flat",
            topic="Apa beda KRL dan MRT?",
            autopilot=True,
        )
        s.add(project)
        s.flush()
        pid = project.id

    assert runner.run(pid) == "done"
    assert (project_dir(pid) / OUTPUT).is_file()

    run = CliRunner().invoke
    res_p = run(app, ["project", "new", "Demo Anicraft", "--kind", "explainer"])
    assert res_p.exit_code == 0
    res_n = run(app, ["niche", "add", "Sains harian", "--kind", "explainer", "--style", "2d-flat"])
    assert res_n.exit_code == 0


def test_anicraft_bundled_engine_and_missing_error(tmp_path, monkeypatch):
    monkeypatch.delenv("ANICRAFT_HOME", raising=False)
    assert anicraft.home() == anicraft.BUNDLED
    assert (anicraft.BUNDLED / "scripts" / "cli.py").is_file()

    monkeypatch.setattr(anicraft, "BUNDLED", tmp_path / "missing")
    client = TestClient(create_app())
    pid = client.post("/api/v1/projects", json={"name": "m", "kind": "explainer"}).json()["id"]
    client.patch(f"/api/v1/projects/{pid}", json={"topic": "Apa saja", "template": "2d-flat"})
    client.post(f"/api/v1/projects/{pid}/run", json={})
    assert worker.run_next()
    first = client.get(f"/api/v1/projects/{pid}/steps").json()[0]
    assert first["status"] == "failed" and "Anicraft" in first["error"]
    storyboard._sync_skill(anicraft.BUNDLED) if False else None
