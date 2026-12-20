import json

from fastapi.testclient import TestClient
from pydantic_ai.models.test import TestModel
from typer.testing import CliRunner

from reelcraft.api.app import create_app
from reelcraft.cli import app
from reelcraft.pipeline import qc, runner
from reelcraft.pipeline.qc import script as script_gate
from reelcraft.pipeline.qc import timeline as timeline_gate
from reelcraft.pipeline.steps import script as script_step
from reelcraft.services import media, projects
from reelcraft.services.projects import ProjectCreate
from reelcraft.storage import script
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir
from reelcraft.storage.models import Media, Scene, StepRun

LONG = (
    "Batang kayu mentah diolah mesin berkecepatan tinggi menjadi ribuan bilah tipis, "
    "lalu bilah itu dikeringkan berhari-hari di ruangan panas agar tidak mudah patah "
    "saat dicelup ke cairan kimia pekat dan panas"
)


def _project(segments: list[str]) -> str:
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        runner.ensure_runs(s, pid)
    script.save(pid, script.Script("Judul", segments))
    return pid


def test_script_fix_strips_labels_splits_and_merges():
    pid = _project(
        ["Hook: [MUSIK] Lihat ini!", LONG, "Wow.", "**Penutup** yang manis #shorts", "Sekian"]
    )
    before = {i.check for i in qc.run("script", project_dir(pid)).issues}
    assert {"artifact", "long-segment"} <= before

    report = qc.run("script", project_dir(pid), fix=True)
    segments = script.load(pid).segments
    assert segments == [
        "Lihat ini! Batang kayu mentah diolah mesin berkecepatan tinggi menjadi ribuan "
        "bilah tipis.",
        "Lalu bilah itu dikeringkan berhari-hari di ruangan panas agar tidak mudah patah saat "
        "dicelup ke cairan kimia pekat dan panas",  # split at the comma before "lalu"
        "Wow. Penutup yang manis. Sekian",  # a last stub joins the one before as a sentence
    ]
    assert all(len(s.split()) <= script_gate.SEGMENT_MAX for s in segments)
    assert [i for i in report.issues if i.fixable] == []
    assert len(report.fixes) >= 3


def test_timeline_gate_finds_gaps_flashes_repeats_and_bad_footage(tmp_path):
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        m = Media(project_id=pid, source="x", status="ready", duration=60)
        s.add(m)
        s.flush()
        good = Scene(media_id=m.id, position=0, start=0, end=5, description="pandai besi menempa")
        bad = Scene(media_id=m.id, position=1, start=5, end=9, description="Gambar buram dan gelap")
        s.add_all([good, bad])
        s.flush()
        ids, media_id = (good.id, bad.id), m.id

    def clip(scene, start, end):
        return {"media_id": media_id, "scene_id": scene, "start": start, "end": end}

    clips = [clip(ids[0], 0, 3), clip(ids[0], 3, 3.5), clip(ids[1], 3.8, 11), clip("gone", 11, 13)]
    (tmp_path / "timeline.json").write_text(json.dumps({"duration": 15, "clips": clips}))
    found = {(i.check, i.clip) for i in timeline_gate.check(tmp_path)}
    assert found == {
        ("repeat", 1),
        ("flash", 1),
        ("gap", 2),
        ("static", 2),
        ("low-quality", 2),
        ("missing-scene", 3),
        ("length-mismatch", None),
    }


def test_a_blocker_fails_the_step(sample_video, monkeypatch):
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        media.add(s, pid, str(sample_video))
    # Everything the model wrote is a label: nothing is left to voice
    nothing = {"core": "c", "lines": ["[MUSIK]", "Narator:"]}
    monkeypatch.setattr(script_step, "llm_model", lambda: TestModel(custom_output_args=nothing))
    assert runner.run(pid, end="script") == "failed"
    with session_scope() as s:
        assert "QC: Naskah kosong" in s.get(StepRun, (pid, "script")).error


def test_reports_after_a_run_and_fix_from_api_and_cli(sample_video):
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        media.add(s, pid, str(sample_video))
    assert runner.run(pid) == "done"
    client = TestClient(create_app())
    base = f"/api/v1/projects/{pid}"
    reports = client.get(f"{base}/qc").json()
    assert set(reports) == set(qc.GATES) and all(reports.values())
    # The 1 s sample is far from a reel's length, and the test channel has no branding
    found = {i["check"]: i["severity"] for i in reports["render"]["issues"]}
    assert found == {"length": "major", "no-watermark": "minor", "no-subscribe": "minor"}

    client.put(f"{base}/script", json={"text": f"# T\n\nNarasi: halo kamu semua\n\n{LONG}\n"})
    fresh = client.get(f"{base}/qc").json()["script"]
    assert {"artifact", "long-segment"} <= {i["check"] for i in fresh["issues"]}
    fixed = client.post(f"{base}/script/fix").json()
    assert fixed["fixes"] and not [i for i in fixed["issues"] if i["fixable"]]
    assert client.post(f"{base}/qc/voice").status_code == 400  # voice reopened by the fix

    out = CliRunner().invoke(app, ["qc", pid[:8], "--fix"])
    assert out.exit_code == 0, out.output
    assert "Tidak ada yang perlu diperbaiki" in out.output and "voice  belum" not in out.output


def test_timeline_gate_flags_contiguous_source_runs(tmp_path):
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        m1 = Media(project_id=pid, source="a", status="ready", duration=60)
        m2 = Media(project_id=pid, source="b", status="ready", duration=60)
        s.add_all([m1, m2])
        s.flush()
        scenes = [
            Scene(media_id=m1.id, position=0, start=0, end=10, description="proses satu"),
            Scene(media_id=m1.id, position=1, start=10, end=20, description="proses dua"),
            Scene(media_id=m2.id, position=0, start=0, end=10, description="proses tiga"),
        ]
        s.add_all(scenes)
        s.flush()
        s1, s2, s3 = (sc.id for sc in scenes)
        m1_id, m2_id = m1.id, m2.id

    def clip(mid, sid, t0, t1, src0, src1):
        return {
            "media_id": mid,
            "scene_id": sid,
            "start": t0,
            "end": t1,
            "source_start": src0,
            "source_end": src1,
        }

    # Case 1: two adjacent clips continuing same source (gap 0.2s, span 6.2s > 5.5s)
    clips = [
        clip(m1_id, s1, 0.0, 3.0, 0.0, 3.0),
        clip(m1_id, s2, 3.0, 6.0, 3.2, 6.2),
        # Case 3: non-contiguous jump on same media (gap 2.0s)
        clip(m1_id, s1, 6.0, 9.0, 8.2, 11.2),
        # Case 4: different media_id immediately after
        clip(m2_id, s3, 9.0, 12.0, 0.0, 3.0),
        # Case 2: single clip with source span 6.0s > 5.5s
        clip(m2_id, s3, 12.0, 18.0, 10.0, 16.0),
    ]
    (tmp_path / "timeline.json").write_text(json.dumps({"duration": 18.0, "clips": clips}))
    issues = [i for i in timeline_gate.check(tmp_path) if i.check == "contiguous-source"]
    assert [(i.clip, i.severity) for i in issues] == [(0, "minor"), (4, "minor")]
    assert "Klip 1-2" in issues[0].message and "6.2s" in issues[0].message
    assert "Klip 5 " in issues[1].message and "6.0s" in issues[1].message


def test_quality_bar_hook_and_heard_defects(tmp_path, monkeypatch):
    from reelcraft.media.probe import VideoInfo
    from reelcraft.pipeline.qc import render as render_gate

    monkeypatch.setattr(render_gate, "probe", lambda path: VideoInfo(50.0, 1080, 1920, 30.0))
    (tmp_path / "voice.json").write_text(
        json.dumps({"duration": 50, "segments": [{"start": 1.2, "end": 3.0, "words": []}]})
    )
    assert "late-hook" in {i.check for i in render_gate.check(tmp_path)}  # a second of nothing

    heard = [("loud-sfx", "SFX di 1.0 s +3.9 dB"), ("long-pause", "jeda"), ("click", "klik")]
    monkeypatch.setattr(render_gate.listen, "check", lambda video, speech: heard)
    found = {i.check: i.severity for i in render_gate.check(tmp_path)}
    assert (found["loud-sfx"], found["long-pause"], found["click"]) == ("major", "major", "blocker")


def test_timeline_gate_flags_scene_bleed(tmp_path):
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        m = Media(project_id=pid, source="x", status="ready", duration=30)
        s.add(m)
        s.flush()
        sc = Scene(media_id=m.id, position=0, start=10.0, end=12.0, description="aman")
        s.add(sc)
        s.flush()
        sid, mid = sc.id, m.id

    def clip(t0, t1, src0, src1):
        return {
            "media_id": mid,
            "scene_id": sid,
            "start": t0,
            "end": t1,
            "source_start": src0,
            "source_end": src1,
        }

    clips = [clip(0.0, 2.0, 10.1, 11.9), clip(2.0, 4.0, 10.1, 12.3), clip(4.0, 6.0, 9.8, 11.5)]
    (tmp_path / "timeline.json").write_text(json.dumps({"duration": 6.0, "clips": clips}))
    bleeds = [
        (i.clip, i.severity) for i in timeline_gate.check(tmp_path) if i.check == "scene-bleed"
    ]
    assert bleeds == [(1, "blocker"), (2, "blocker")]


def test_low_quality_reason_ignores_bokeh_and_keeps_real_defects():
    from reelcraft.pipeline import matching

    assert matching.low_quality_reason("Latar gelap buram.") is None
    assert matching.low_quality_reason("Tangan membentuk teko, latar hijau buram.") is None
    assert matching.low_quality_reason("Tanah penuh pecahan bata di dekat tungku.") is None
    assert matching.low_quality_reason("Gerabah gelap di atas roda putar.") is None
    assert matching.low_quality_reason("Gambar buram dan gelap") == "buram"
    assert matching.low_quality_reason("gambar sangat buram karena gerakan") == "buram"
    assert matching.low_quality_reason("video pecah di bagian tepi") == "pecah"
    assert matching.low_quality_reason("ada watermark di pojok kanan") == "watermark"
    assert matching.low_quality_reason("pencahayaan terlalu gelap") == "gelap"
    assert matching.low_quality_reason("Latar gelap. Gambar terlalu gelap.") == "gelap"


def test_script_fix_preserves_scene_picks():
    seg1 = "Hook: [MUSIK] Teko keramik bermotif bunga berkilau perak."
    seg2 = LONG
    pid = _project([seg1, seg2])
    script.save_picks(pid, {seg1: "scene-hook", seg2: "scene-long"})

    report = qc.run("script", project_dir(pid), fix=True)
    assert report.fixes
    saved = script.load(pid).segments
    picks = script.load_picks(pid)
    assert picks.get(saved[0]) == "scene-hook"
    assert picks.get(saved[1]) == "scene-long"


def test_timeline_gate_flags_unnatural_slowmo(tmp_path):
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        m = Media(project_id=pid, source="x", status="ready", duration=30)
        s.add(m)
        s.flush()
        sc = Scene(media_id=m.id, position=0, start=0.0, end=10.0, description="aman")
        s.add(sc)
        s.flush()
        sid, mid = sc.id, m.id

    def clip(t0, t1, src0, src1):
        return {
            "media_id": mid,
            "scene_id": sid,
            "start": t0,
            "end": t1,
            "source_start": src0,
            "source_end": src1,
        }

    # 1.08x ok, 1.25x major, 2.0x blocker
    clips = [clip(0.0, 2.0, 0.0, 1.85), clip(2.0, 4.0, 2.0, 3.6), clip(4.0, 6.0, 4.0, 5.0)]
    (tmp_path / "timeline.json").write_text(json.dumps({"duration": 6.0, "clips": clips}))
    slowmo = [(i.clip, i.severity) for i in timeline_gate.check(tmp_path) if i.check == "slow-mo"]
    assert slowmo == [(1, "major"), (2, "blocker")]
