import json
import sys

import numpy as np
import pytest
from fastapi.testclient import TestClient
from typer.testing import CliRunner

from reelcraft.ai import models, tts
from reelcraft.ai.models import ProviderUnavailable
from reelcraft.api.app import create_app
from reelcraft.cli import app
from reelcraft.core.errors import ReelcraftError
from reelcraft.media.transcribe import Word, align
from reelcraft.pipeline import runner
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps import voice
from reelcraft.services import media, projects
from reelcraft.services.projects import ProjectCreate, ProjectUpdate
from reelcraft.storage import script, settings
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import StepRun


def _status(pid: str, step: str) -> str:
    with session_scope() as s:
        run = s.get(StepRun, (pid, step))
        return run.status if run else "pending"


def _voiced(sample_video) -> str:
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        projects.update(s, pid, ProjectUpdate(topic="Warna", template="kenapa"))
        media.add(s, pid, str(sample_video))
    assert runner.run(pid) == "done"
    return pid


def test_align_keeps_script_spelling_and_fills_unheard_words():
    heard = [Word("halo", 0.0, 0.4), Word("dua", 1.0, 1.2), Word("puluh", 1.2, 1.4)]
    words = align(["Halo,", "20", "orang!"], heard, duration=3.0)
    assert [w.text for w in words] == ["Halo,", "20", "orang!"]
    assert (words[0].start, words[0].end) == (0.0, 0.4)
    # Nothing matched after "Halo": the rest share the time up to the end of the audio
    assert words[1].start == 0.4 and words[2].end == 3.0
    assert words[1].end == words[2].start


def test_script_parse_roundtrip():
    text = "# Judul\n\nKalimat satu\nlanjut.\n\n\nKalimat dua.\n"
    parsed = script.parse(text)
    assert parsed == script.Script("Judul", ["Kalimat satu lanjut.", "Kalimat dua."])
    assert script.parse(script.to_text(parsed)) == parsed
    assert script.parse("Tanpa judul.").segments == ["Tanpa judul."]


def test_run_writes_script_audio_and_word_timings(sample_video):
    pid = _voiced(sample_video)
    assert script.load(pid) == script.Script(  # the opener names the video
        "Tahukah kamu warna ini?", ["Tahukah kamu warna ini?", "Ini scene kedua."]
    )
    timings = json.loads((project_dir(pid) / voice.TIMINGS).read_text())
    assert timings["duration"] == 1.0  # last word ends 0.95, + TAIL, snapped to a frame
    first, second = timings["segments"]
    assert [w["text"] for w in first["words"]] == ["Tahukah", "kamu", "warna", "ini?"]
    assert (first["start"], second["start"]) == (0.0, 0.4)
    assert (project_dir(pid) / voice.AUDIO).stat().st_size > 40_000


def test_saving_script_counts_as_done_and_reopens_voice(sample_video):
    pid = _voiced(sample_video)
    client = TestClient(create_app())
    base = f"/api/v1/projects/{pid}/script"
    saved = client.put(base, json={"text": "# Baru\n\nSatu.\n\nDua."})
    assert saved.status_code == 200 and saved.json()["text"] == "# Baru\n\nSatu.\n\nDua.\n"
    assert (_status(pid, "script"), _status(pid, "voice")) == ("done", "pending")
    assert client.put(base, json={"text": "# Judul saja"}).status_code == 400
    assert client.get("/api/v1/projects/nope/script").status_code == 404

    runner.claim(pid, "voice", None)
    assert client.put(base, json={"text": "Lagi."}).status_code == 400  # busy


def test_brief_validates_template_and_stales_the_script(sample_video):
    pid = _voiced(sample_video)
    with session_scope() as s:
        with pytest.raises(ReelcraftError, match="Template tidak dikenal"):
            projects.update(s, pid, ProjectUpdate(template="nope"))
        projects.update(s, pid, ProjectUpdate(template="kenapa"))  # unchanged: nothing reruns
    assert _status(pid, "script") == "done"
    with session_scope() as s:
        out = projects.update(s, pid, ProjectUpdate(topic=" ", instructions="Lucu"))
    assert (out.topic, out.instructions) == (None, "Lucu")
    assert (_status(pid, "script"), _status(pid, "voice")) == ("pending", "pending")
    assert "bebas" in TestClient(create_app()).get("/api/v1/templates").json()


def test_script_needs_topic_or_described_scenes():
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
    with pytest.raises(ReelcraftError, match="topik"):
        runner.STEPS["script"](StepContext(pid, "script", project_dir(pid)))


def test_voice_retries_overload(sample_video, monkeypatch):
    pid = _voiced(sample_video)
    monkeypatch.setattr(models, "RETRY_WAITS", (0,))
    calls = []

    def busy(text):
        calls.append(text)
        raise ProviderUnavailable("sibuk")

    monkeypatch.setattr(voice, "synthesize", busy)
    assert runner.run(pid, start="voice") == "failed"
    assert len(calls) == 2


def test_tts_settings_errors():
    with pytest.raises(ReelcraftError, match="Gemini API key"):
        tts.synthesize("halo")
    with session_scope() as s:
        settings.put(s, "tts_model", "elevenlabs:x")
    with pytest.raises(ReelcraftError, match="tidak didukung"):
        tts.synthesize("halo")


def test_cli_brief_and_script_editor(sample_video, monkeypatch, tmp_path):
    pid = _voiced(sample_video)
    cli = CliRunner().invoke
    out = cli(app, ["project", "brief", pid[:8], "--topic", "Laut", "--template", "proses"])
    assert out.exit_code == 0 and "topik: Laut" in out.output and "proses" in out.output
    assert cli(app, ["project", "brief", pid[:8], "--template", "x"]).exit_code == 1

    editor = tmp_path / "editor.py"  # stands in for $EDITOR: edits the file it is given
    editor.write_text(
        "import pathlib, sys\n"
        "p = pathlib.Path(sys.argv[1])\n"
        "p.write_text(p.read_text().replace('Tahukah', 'Tahu'))\n"
    )
    monkeypatch.setenv("EDITOR", f"{sys.executable} {editor}")
    assert cli(app, ["script", pid[:8]]).exit_code == 0
    assert script.load(pid).segments[0] == "Tahu kamu warna ini?"
    monkeypatch.setenv("EDITOR", "true")
    assert "Tidak ada perubahan" in cli(app, ["script", pid[:8]]).output
    monkeypatch.setenv("EDITOR", "false")
    assert cli(app, ["script", pid[:8]]).exit_code == 1


def test_timeouts_are_transient_and_models_carry_a_limit():
    from pydantic_ai.exceptions import ModelTimeoutError

    with pytest.raises(ProviderUnavailable, match="tidak bisa dihubungi"), models.ai_errors():
        raise ModelTimeoutError(model_name="m", message="ReadTimeout")
    with session_scope() as s:
        model = models.build(s, "9router:kimi")
    assert (model.settings or {}).get("timeout") == models.TIMEOUT


def test_tts_pauses_are_capped_and_the_noise_bursts_dropped():
    from reelcraft.media.audio import MAX_PAUSE, tidy

    rate = 24_000
    t = np.arange(rate // 2) / rate
    word = (np.sin(2 * np.pi * 220 * t) * 8000).astype(np.int16)  # 0.5 s of "speech"
    hush = lambda s: np.zeros(int(rate * s), np.int16)  # noqa: E731
    burst = np.random.default_rng(0).choice([-32768, 32767], int(rate * 0.18)).astype(np.int16)
    blip = np.array(
        [8000, 0, 0, 24000, 0, -17500, 0, 0, 25000, 25000, -10000], np.int16
    )  # Gemini's
    raw = np.concatenate([blip, hush(0.5), word, hush(1.2), word, hush(0.2), burst, hush(0.1)])
    out = np.frombuffer(tidy(raw.tobytes(), rate), np.int16)
    assert np.abs(out).max() < 32000  # the burst is gone
    assert np.abs(out[: int(rate * 0.1)]).max() == 0  # so is the blip before the first word
    assert len(out) / rate == pytest.approx(2 * 0.5 + MAX_PAUSE + 2 * 0.15, abs=0.03)
    silence = hush(1).tobytes()
    assert tidy(silence, rate) == silence  # nothing heard: left alone

    # A breath (-48 dBFS) in the pause is pause to a listener: capped like silence, so the
    # listening check measures no longer gap than MAX_PAUSE
    breath = (np.sin(2 * np.pi * 90 * np.arange(int(rate * 0.8)) / rate) * 180).astype(np.int16)
    out = np.frombuffer(tidy(np.concatenate([word, breath, word]).tobytes(), rate), np.int16)
    assert len(out) / rate == pytest.approx(2 * 0.5 + MAX_PAUSE, abs=0.03)


def test_script_tells_one_story_with_one_shot_per_sentence(monkeypatch):
    from pydantic_ai.messages import ModelResponse, ToolCallPart
    from pydantic_ai.models.function import FunctionModel

    from reelcraft.pipeline.steps import script as step
    from reelcraft.storage.models import Media, Scene

    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        m = Media(project_id=pid, source="/v/Kebab desa.mp4", status="ready", duration=120)
        s.add(m)
        s.flush()
        for i in range(30):  # 0-9 a farm, 10-29 the cooking
            what = "kebun kubis" if i < 10 else "memanggang daging"
            s.add(Scene(media_id=m.id, position=i, start=i * 4, end=i * 4 + 4, description=what))
        runner.ensure_runs(s, pid)
    prompts = []

    def answer(messages, info):
        prompts.append(str(messages[-1].parts[-1].content))
        if info.output_tools[0].name.endswith("Story") or "rentang" in prompts[-1]:
            out = {"start": 10, "end": 29, "hook": 28, "topic": "Memanggang daging"}
        else:
            n = prompts[-1].count(" -> ")
            out = {"core": "c", "lines": [f"Kalimat {k}." for k in range(n)]}
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, out)])

    monkeypatch.setattr(step, "llm_model", lambda: FunctionModel(answer))
    step.run(StepContext(pid, "script", project_dir(pid)))
    assert "Judul video sumber: Kebab desa" in prompts[0]
    assert "Topik: Memanggang daging" in prompts[1] and "HOOK" in prompts[1]
    picks = script.load_picks(pid)
    assert len(picks) == step.LINES
    with session_scope() as s:
        picked = [s.get(Scene, sid) for sid in picks.values()]
    assert picked[0].position == 28  # the model's opener
    assert all(sc.position >= 10 for sc in picked)  # nothing from the other subject
    assert [sc.position for sc in picked[1:]] == sorted(sc.position for sc in picked[1:])


def _narration_with_closing_burst(gap: float):
    """A 1 s word (peak 0.15), `gap` s of hush, then 0.1 s of full-scale noise, at 24 kHz."""
    import numpy as np

    rate = 24_000
    word = (0.15 * 32768 * np.sin(2 * np.pi * 200 * np.arange(rate) / rate)).astype(np.int16)
    burst = np.random.default_rng(0).choice([-32768, 32767], int(rate * 0.1)).astype(np.int16)
    return rate, np.concatenate([word, np.zeros(int(rate * gap), np.int16), burst]).tobytes()


@pytest.mark.parametrize("gap", [0.0, 0.03, 0.06, 0.3])
def test_nothing_louder_than_the_narration_plays_after_its_last_word(gap):
    import numpy as np

    from reelcraft.media.audio import anomalies, end_at

    rate, pcm = _narration_with_closing_burst(gap)
    assert anomalies(pcm, rate)
    out = end_at(pcm, rate, 1.0)
    assert np.abs(np.frombuffer(out, np.int16)).max() < 0.2 * 32768
    assert not anomalies(out, rate)
    assert len(out) // 2 / rate <= 1.05  # at most TAIL after the last word


def test_qc_reports_where_the_voice_clips(tmp_path):
    import json
    import wave

    from reelcraft.pipeline.qc import voice as qc

    rate, pcm = _narration_with_closing_burst(0.03)
    with wave.open(str(tmp_path / "voice.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    seg = {"text": "a", "start": 0.0, "end": 1.0, "words": [{"text": "a", "start": 0, "end": 1.0}]}
    (tmp_path / "voice.json").write_text(json.dumps({"duration": 1.13, "segments": [seg]}))
    assert [i.check for i in qc.check(tmp_path)] == ["clipping"]


def test_qc_names_the_segment_a_burst_is_in(tmp_path):
    import json
    import wave

    from reelcraft.pipeline.qc import voice as qc

    rate, pcm = _narration_with_closing_burst(0.0)  # word 0-1 s, burst 1.0-1.1 s
    with wave.open(str(tmp_path / "voice.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)
    segs = [
        {"text": "a", "start": 0.0, "end": 0.5, "words": [{"text": "a", "start": 0, "end": 0.5}]},
        {"text": "b", "start": 0.5, "end": 1.4, "words": [{"text": "b", "start": 0.5, "end": 1.4}]},
    ]
    (tmp_path / "voice.json").write_text(json.dumps({"duration": 1.1, "segments": segs}))
    [issue] = qc.check(tmp_path)
    assert (issue.segment, "segmen 2" in issue.message) == (1, True)


def test_voice_is_made_again_while_a_burst_sits_inside_the_speech(sample_video, monkeypatch):
    from reelcraft.ai.tts import _wav
    from reelcraft.pipeline import qc

    burst = np.random.default_rng(0).choice([-32768, 32767], 2_400).astype(np.int16)
    # Inside the speech: before the last word ends (0.95 s in the offline Whisper)
    dirty = np.zeros(24_000, np.int16)
    dirty[6_000:8_400] = burst
    takes = [_wav(dirty.tobytes()), _wav(b"\0\0" * 24_000)]
    monkeypatch.setattr(voice, "synthesize", lambda text: takes.pop(0))
    pid = _voiced(sample_video)
    assert takes == []  # made twice
    assert not [i for i in qc.load(project_dir(pid), "voice").issues]


def test_loudness_failure_names_the_seconds_that_drift():
    from reelcraft.media.qc import _drift

    def row(t, s):  # ebur128's log line, as ffmpeg prints it
        return f"[Parsed_ebur128_0 @ 0x1] t: {t}  TARGET:-23 LUFS  M: -20.0 S: {s}  I: -15.7 LUFS"

    log = "\n".join(
        [row(1.0, -30.0)]  # under 3 s: no full window yet, never named
        + [row(t / 10, -14.0) for t in range(30, 60)]
        + [row(t / 10, -19.0) for t in range(60, 80)]  # 6.0-7.9 s, too quiet
        + [row(t / 10, -9.0) for t in range(100, 110)]  # 10.0-10.9 s, too loud
    )
    assert _drift(log) == "; menyimpang di 6.0-7.9 s (terlalu pelan), 10.0-10.9 s (terlalu keras)"
    assert _drift(row(5.0, -14.5)) == ""


def test_short_cut_footage_keeps_tight_story_and_uses_anchors(monkeypatch):
    from pydantic_ai.messages import ModelResponse, ToolCallPart
    from pydantic_ai.models.function import FunctionModel

    from reelcraft.pipeline.steps import script as step
    from reelcraft.storage.models import Media, Scene

    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        m = Media(project_id=pid, source="/v/Teko keramik.mp4", status="ready", duration=100)
        s.add(m)
        s.flush()
        # 2 unrelated 3.0s intro scenes + 40 short-cut 1.4s process scenes
        for i in range(2):
            s.add(
                Scene(
                    media_id=m.id,
                    position=i,
                    start=i * 3.0,
                    end=i * 3.0 + 3.0,
                    description="intro tungku",
                )
            )
        for i in range(40):
            st = 6.0 + i * 1.4
            s.add(
                Scene(
                    media_id=m.id,
                    position=i + 2,
                    start=st,
                    end=st + 1.4,
                    description=f"proses teko {i}",
                )
            )
        runner.ensure_runs(s, pid)

    def answer(messages, info):
        content = str(messages[-1].parts[-1].content)
        if info.output_tools[0].name.endswith("Story") or "rentang" in content:
            # Verify duration & full text are included in the STORY prompt
            assert "(1.4s)" in content
            out = {
                "start": 2,
                "end": 35,
                "hook": 34,
                "anchors": [4, 9, 14, 20, 26, 32],
                "topic": "Membuat teko keramik",
            }
        else:
            n = content.count(" -> ")
            assert n == step.LINES
            out = {"core": "c", "lines": [f"Kalimat {k}." for k in range(n)]}
        return ModelResponse(parts=[ToolCallPart(info.output_tools[0].name, out)])

    monkeypatch.setattr(step, "llm_model", lambda: FunctionModel(answer))
    step.run(StepContext(pid, "script", project_dir(pid)))
    story_ids = script.load_story_scenes(pid)
    assert len(story_ids) == 34  # indices 2..35 only, never widened to intro scenes 0..1
    picks = script.load_picks(pid)
    assert len(picks) == step.LINES
    with session_scope() as s:
        picked_pos = [s.get(Scene, sid).position for sid in picks.values()]
    assert picked_pos == [34, 4, 9, 14, 20, 26, 32]


def test_adaptive_pick_never_collapses_on_short_cut_footage():
    from reelcraft.pipeline.steps import script as step

    scenes = [(f"s{i}", i * 1.3, 1.3, f"sc {i}") for i in range(30)]
    scenes.append(("long1", 40.0, 3.0, "long 1"))
    scenes.append(("long2", 43.0, 3.0, "long 2"))
    picked = step.pick(scenes, step.LINES, "long1")
    assert len(picked) == step.LINES
    assert picked[0][0] == "long1"


def test_last_anchor_leaves_closing_buffer():
    from reelcraft.pipeline.steps import script as step

    scenes = [(f"s{i}", i * 3.0, 3.0, f"sc {i}") for i in range(20)]
    # LLM placed last anchor at `end` (19): _valid_anchors pulls it back to <= 17
    valid = step._valid_anchors([2, 5, 8, 12, 15, 19], 0, 19, 10, scenes, 6)
    assert valid and int(valid[-1][1:]) <= 17
    # Fallback pick() also leaves >= 2 trailing scenes
    picked = step.pick(scenes, 7, "s10")
    assert int(picked[-1][0][1:]) <= 17
