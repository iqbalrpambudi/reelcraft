import io
import json
import os
import subprocess
import sys
import time
import wave
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from reelcraft.ai import agent
from reelcraft.api.app import create_app
from reelcraft.core.config import get_settings
from reelcraft.core.errors import ReelcraftError
from reelcraft.media import qc
from reelcraft.media.probe import VideoInfo
from reelcraft.media.transcribe import Word
from reelcraft.pipeline import runner, worker
from reelcraft.pipeline.context import Cancelled
from reelcraft.pipeline.qc import render as render_gate
from reelcraft.pipeline.steps.explainer import engine as explainer
from reelcraft.pipeline.steps.explainer import storyboard
from reelcraft.pipeline.steps.explainer import voice as voice_step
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
narration = "Direvisi ya." if prompt.startswith("Revise") else "Halo dunia."
board.write_text(json.dumps({"scenes": [
    {"id": "s01-hook", "narration": narration}, {"id": "s02-end", "narration": "Sampai jumpa."}
]}))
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
if command == "props":
    props = pathlib.Path("public", "projects", slug, "props.json")
    props.parent.mkdir(parents=True, exist_ok=True)
    props.write_text('{"fps": 30, "narrationIntervals": [[0, 30]], "scenes": [{"sfx": []}]}')
if command == "render":
    pathlib.Path("out").mkdir(exist_ok=True)
    pathlib.Path("out", slug + ".mp4").write_bytes(b"mp4")
"""
RATE = 24_000


def _speech(*parts: tuple[str, float]) -> bytes:
    """WAV of tone bursts ("say", seconds) and silences ("", seconds), like a TTS take."""
    t = [np.sin(np.arange(round(s * RATE)) * 0.06) * (0.3 if kind else 0) for kind, s in parts]
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.concatenate(t) * 32767).astype(np.int16).tobytes())
    return out.getvalue()


@pytest.fixture
def voice(monkeypatch) -> dict[str, list[Word]]:
    """Gemini and Whisper stand-ins: one take of two words a sentence, heard as `heard` says."""
    calls: dict[str, list[Word]] = {"heard": [], "takes": []}

    def synthesize(text: str) -> bytes:
        calls["takes"].append(text)  # pyright: ignore[reportArgumentType]
        sentences = text.split("\n\n")
        parts = [p for _ in sentences for p in (("say", 0.4), ("say", 0.4), ("", 0.3))]
        calls["heard"] = [
            Word(w, 1.1 * i + 0.4 * k, 1.1 * i + 0.4 * (k + 1))
            for i, s in enumerate(sentences)
            for k, w in enumerate(s.split())
        ]
        return _speech(*parts)

    monkeypatch.setattr(voice_step, "synthesize", synthesize)
    monkeypatch.setattr(voice_step, "transcribe", lambda audio, model, report: calls["heard"])
    monkeypatch.setattr(render_gate, "probe", lambda path: VideoInfo(40.0, 1080, 1920, 30.0))
    return calls


@pytest.fixture
def engine(tmp_path, monkeypatch, voice) -> Path:
    root, bin_dir = tmp_path / "engines" / "remotion", tmp_path / "bin"
    root.mkdir(parents=True)
    bin_dir.mkdir()
    (root / "package.json").write_text('{"name": "reelcraft-remotion"}')
    skill = tmp_path / ".claude" / "skills" / "explainer-video"
    skill.mkdir(parents=True)
    (skill / "SKILL.md").write_text("workflow")
    for name, code in (("claude", FAKE_CLAUDE), ("pnpm", FAKE_PNPM)):
        tool = bin_dir / name
        tool.write_text(f"#!{sys.executable}\n{code}")
        tool.chmod(0o755)
    monkeypatch.setenv("PATH", f"{bin_dir}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("REMOTION_HOME", str(root))
    monkeypatch.setenv("REELCRAFT_AI_MODEL", "claude-code:opus")
    get_settings.cache_clear()
    return root


def test_explainer_from_topic_to_render(engine):
    client = TestClient(create_app())
    pid = client.post("/api/v1/projects", json={"name": "globe", "kind": "explainer"}).json()["id"]
    base = f"/api/v1/projects/{pid}"
    assert client.patch(base, json={"template": "dark-mystery"}).status_code == 200
    assert client.patch(base, json={"template": "kraft-warm"}).status_code == 400  # not offered
    assert client.patch(base, json={"template": "listicle"}).status_code == 400  # a reel preset
    client.patch(base, json={"topic": "Negara yang memindahkan ibu kota", "template": "globe"})
    steps = [s["step"] for s in client.get(f"{base}/steps").json()]
    assert steps == ["storyboard", "stills", "voice", "render"]

    # A plain run stops at the stills: voice waits for the user's approval
    client.post(f"{base}/run", json={})
    assert worker.run_next()
    status = {s["step"]: s for s in client.get(f"{base}/steps").json()}
    assert status["stills"]["status"] == "done" and status["voice"]["status"] == "pending"
    again = client.post(f"{base}/run", json={})  # nothing to run before the approval
    assert again.status_code == 400 and "disetujui" in again.json()["detail"]
    # Stills of an unchanged storyboard are current: a rerun doesn't render them again
    assert runner.run(pid, "stills", "stills") == "done"
    assert (engine / "pnpm.log").read_text().split().count("stills") == 1
    # ...but the agent's own scene (the `custom` element) changing makes them stale
    scene = engine / "projects" / f"rc-{pid[:8]}" / "scenes" / "flood.tsx"
    scene.parent.mkdir()
    scene.write_text("export default () => null")
    os.utime(scene, (time.time() + 5, time.time() + 5))
    assert runner.run(pid, "stills", "stills") == "done"
    assert (engine / "pnpm.log").read_text().split().count("stills") == 2
    assert "3D globe" in (engine / "prompts.log").read_text()
    assert (engine / "model.log").read_text() == "opus"  # the one AI model of Settings

    view = client.get(f"{base}/explainer").json()
    assert view["scenes"][0] == {"id": "s01-hook", "narration": "Halo dunia."}
    assert view["stills"] == ["stills/contact-sheet.png", "stills/s01-hook-1.png"]
    assert view["notes"] == "Storyboard siap." and not view["approved"]

    assert client.post(f"{base}/explainer/approve").status_code == 202
    assert worker.run_next()
    assert all(s["status"] == "done" for s in client.get(f"{base}/steps").json())
    assert (project_dir(pid) / OUTPUT).read_bytes() == b"mp4"
    assert client.get(f"{base}/explainer").json()["approved"]

    # Rerunning the storyboard rewrites it, so the run stops at the stills for a new approval
    client.post(f"{base}/run", json={"start": "storyboard"})
    assert worker.run_next()
    status = {s["step"]: s["status"] for s in client.get(f"{base}/steps").json()}
    assert status["stills"] == "done" and status["voice"] == "pending"
    assert client.post(f"{base}/explainer/approve").status_code == 202
    assert worker.run_next()

    # Feedback goes to Claude as a revision; the changed storyboard needs a new approval
    assert client.post(f"{base}/explainer/revise", json={"note": " "}).status_code == 400
    client.post(f"{base}/explainer/revise", json={"note": "Hook lebih pendek"})
    assert client.get(f"{base}/explainer").json()["revision"] == "Hook lebih pendek"
    assert worker.run_next()
    view = client.get(f"{base}/explainer").json()
    assert view["scenes"][0]["narration"] == "Direvisi ya."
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
    assert "acceptEdits" not in args and f"Bash(pnpm validate {name}:*)" in args
    assert args[args.index("--disallowedTools") + 1] == "Agent"  # no subagents
    assert f"Bash(rtk pnpm validate {name}:*)" in args  # rtk-prefixed, the same commands only
    assert "caveman" in (engine / "prompts.log").read_text()  # terse between tool calls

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
    assert (project_dir(pid) / OUTPUT).is_file()


def _approved_project(engine: Path) -> tuple[str, Path]:
    with session_scope() as s:
        project = Project(name="v", kind="explainer", topic="Apa saja", autopilot=True)
        s.add(project)
        s.flush()
        pid = project.id
    assert runner.run(pid, "storyboard", "storyboard") == "done"
    return pid, engine / "public" / "projects" / explainer.slug(pid)


def test_voice_is_one_take_cut_in_the_pauses(engine, voice):
    pid, public = _approved_project(engine)
    assert runner.run(pid, "voice", "voice") == "done"
    [take] = voice["takes"]
    assert take == "Halo dunia.\n\nSampai jumpa."
    timing = json.loads((public / "timing.json").read_text())
    assert timing["gapless"]
    first, second = timing["scenes"]["s01-hook"], timing["scenes"]["s02-end"]
    # Sentence one ends at 0.8 s, two starts at 1.1 s: the cut is at 0.95 s, so each clip holds half
    # the pause and the two add up to the whole take
    assert first["words"][0]["start"] == 0 and first["duration"] == pytest.approx(0.95, abs=0.01)
    assert second["words"][0]["start"] == pytest.approx(0.15, abs=0.01)
    assert first["duration"] + second["duration"] == pytest.approx(2.2, abs=0.01)
    assert second["text"] == "Sampai jumpa." and (engine / "public" / second["file"]).is_file()

    assert runner.run(pid, "voice", "voice") == "done"
    assert len(voice["takes"]) == 1  # same narration and voice: cached

    (public / "timing.json").unlink()
    voice["heard"] = []  # a take that read something else, or skipped sentences

    def wrong(audio, model, report):
        return [Word("Read", 0, 0.1), Word("the", 0.1, 0.2), Word("following", 0.2, 0.3)]

    voice_step.transcribe = wrong  # pyright: ignore[reportAttributeAccessIssue]
    assert runner.run(pid, "voice", "voice") == "failed"
    with session_scope() as s:
        assert "tidak sesuai naskah" in (s.get(StepRun, (pid, "voice")).error or "")


def _wav_file(path: Path, pcm: np.ndarray) -> Path:
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.astype(np.int16).tobytes())
    return path


def test_audio_qc_hears_long_pauses_loud_sfx_and_clicks(tmp_path):
    take = np.frombuffer(_speech(("say", 1.0), ("", 0.4), ("say", 1.0))[44:], np.int16)

    def heard(path: Path, speech: list) -> list[str]:
        return [message for _, message in qc.check(path, speech)]

    voice = _wav_file(tmp_path / "clean.wav", take)
    issues = heard(voice, [(0, 2.4)])
    assert not [i for i in issues if "jeda" in i or "klik" in i], issues

    clicky = take.astype(np.int32)
    clicky[round(1.2 * RATE)] = 30000  # in the pause
    assert any("klik di 1.2" in i for i in heard(_wav_file(tmp_path / "c.wav", clicky), []))
    consonant = take.astype(np.int32)
    consonant[round(0.5 * RATE) : round(0.5 * RATE) + 40 : 2] = 25000  # a hiss inside a word
    issues = heard(_wav_file(tmp_path / "s.wav", consonant), [])
    assert not [i for i in issues if "klik" in i], issues

    slow = np.frombuffer(_speech(("say", 1.0), ("", 1.2), ("say", 1.0))[44:], np.int16)
    assert any(
        i.startswith("jeda 1.") for i in heard(_wav_file(tmp_path / "p.wav", slow), [(0, 3.2)])
    )

    # An SFX is judged against the voice before the mix: ~9.5 dB hotter than it at full volume,
    # under it at 0.3
    sfx = _wav_file(
        tmp_path / "sfx.wav", np.clip(take[: RATE // 4].astype(np.int32) * 3, -32767, 32767)
    )
    [(_, loud)] = qc.loud_sfx([voice], [(2.4, sfx, 1.0)])
    assert loud.startswith("SFX di 2.4 s +"), loud
    assert qc.loud_sfx([voice], [(2.4, sfx, 0.3)]) == []


def test_the_bundled_engine_is_the_default(monkeypatch):
    monkeypatch.delenv("REMOTION_HOME", raising=False)
    assert explainer.home() == explainer.BUNDLED
    assert (
        explainer.BUNDLED.parents[1].joinpath("backend/pyproject.toml").is_file()
    )  # the repo root


def test_the_agent_reads_the_skill_inside_its_workspace(engine):
    storyboard._sync_skill(engine)
    assert (engine / ".claude/skills/explainer-video/SKILL.md").read_text() == "workflow"


def test_explainer_needs_the_engine(tmp_path, monkeypatch):
    monkeypatch.delenv("REMOTION_HOME", raising=False)
    monkeypatch.setattr(explainer, "BUNDLED", tmp_path / "missing")  # as in an installed wheel
    client = TestClient(create_app())
    pid = client.post("/api/v1/projects", json={"name": "x", "kind": "explainer"}).json()["id"]
    base = f"/api/v1/projects/{pid}"
    client.patch(base, json={"topic": "Apa saja"})
    client.post(f"{base}/run", json={})
    assert worker.run_next()
    [first, *_] = client.get(f"{base}/steps").json()
    assert first["status"] == "failed" and "Remotion" in first["error"]
    assert client.get(f"/api/v1/projects/{_reel(client)}/explainer").status_code == 400


def _reel(client: TestClient) -> str:
    return client.post("/api/v1/projects", json={"name": "reel"}).json()["id"]


def test_reel_projects_keep_their_pipeline():
    client = TestClient(create_app())
    steps = [s["step"] for s in client.get(f"/api/v1/projects/{_reel(client)}/steps").json()]
    assert steps[0] == "ingest" and "storyboard" not in steps
    themes = {t["key"]: t for t in client.get("/api/v1/explainer-themes").json()}
    assert themes["globe"] == {
        "key": "globe",
        "label": "Globe map",
        "dimension": "3d",
        "engine": "remotion",
    }


def test_cancel_kills_a_silent_command(tmp_path, monkeypatch):
    class Ctx:
        def progress(self, percent: int, message: str) -> None:
            raise Cancelled

    monkeypatch.setattr(explainer, "WATCH_SECONDS", 0.05)
    began = time.monotonic()
    with pytest.raises(Cancelled):
        explainer.run(Ctx(), ["sleep", "30"], tmp_path, explainer.say(10, "diam"))  # pyright: ignore[reportArgumentType]
    assert time.monotonic() - began < 5


def test_antigravity_agent_writes_only_in_its_folder(tmp_path, monkeypatch):
    root = tmp_path / "engine"
    for path in ("src/x.ts", "projects/rc-other/storyboard.json", "package.json"):
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_text("")
    monkeypatch.setattr(agent.shutil, "which", lambda binary: f"/bin/{binary}")
    folder = root / "projects" / "rc-mine"
    line = agent.command("antigravity:gemini-x", "go", root, folder, ["pnpm validate rc-mine"])
    options = json.loads(line[-1].removeprefix("--settings="))
    assert options["permissions"] == {
        "allow": ["command(pnpm validate rc-mine)"],
        "deny": [
            f"write_file({root}/package.json)",
            f"write_file({root}/projects/rc-other/)",
            f"write_file({root}/src/)",
        ],
    }
    with pytest.raises(ReelcraftError, match="claude-code"):
        agent.command("google:gemini-x", "go", root, folder, [])

    follow = agent.Follow("antigravity:gemini-x")
    tool = {"step_type": "tool", "state": "ACTIVE", "tool_name": "run_command"}
    tool["tool_info"] = {"parameters": {"CommandLine": "pnpm validate rc-mine"}}
    assert follow(json.dumps({"event": "step_update", "step_update": tool})) == (
        7,
        "Antigravity CLI: run_command pnpm validate rc-mine",
    )
    denied = {"status": "SUCCESS", "response": "", "denied_actions": [{"action": "write_file"}]}
    follow(json.dumps({"event": "result", "result": denied}))
    with pytest.raises(ReelcraftError, match="ditolak: write_file"):
        follow.result()


def test_explainer_gates_report_like_a_reel(engine, monkeypatch):
    from reelcraft.pipeline import qc as gates

    with session_scope() as s:
        project = Project(name="g", kind="explainer", topic="Apa saja", autopilot=True)
        s.add(project)
        s.flush()
        pid = project.id
    click = lambda video, speech: [("click", "klik di 0.1 s")]  # noqa: E731
    monkeypatch.setattr(render_gate.listen, "check", click)
    assert runner.run(pid) == "failed"  # a click fails the render, as before
    client = TestClient(create_app())
    reports = client.get(f"/api/v1/projects/{pid}/qc").json()
    assert set(reports) == {"stills", "render"}
    assert reports["stills"]["issues"][0]["check"] == "hook-too-short"  # "Halo dunia." is two words
    assert not reports["stills"]["issues"][0]["fixable"]  # the agent revises, not auto-fix
    [click] = reports["render"]["issues"]
    assert (click["check"], click["severity"]) == ("click", "blocker")
    with session_scope() as s:
        assert "klik di 0.1 s" in (s.get(StepRun, (pid, "render")).error or "")
    assert gates.run("script", project_dir(pid), kind="explainer") is None  # no reel gates
    assert client.post(f"/api/v1/projects/{pid}/script/fix").status_code == 400
