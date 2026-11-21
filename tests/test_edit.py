import itertools
import json
from dataclasses import asdict

from fastapi.testclient import TestClient

from reelcraft.api.app import create_app
from reelcraft.pipeline import matching, runner
from reelcraft.pipeline.matching import MAX_SHOT, MIN_SHOT, Shot
from reelcraft.pipeline.steps import edit
from reelcraft.services import media, projects
from reelcraft.services.projects import ProjectCreate, ProjectUpdate
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir


def test_windows_are_gapless_and_between_min_and_max():
    segments = [(0.0, 1.2, "a"), (1.5, 2.4, "b"), (2.6, 9.0, "c")]
    wins = matching.windows(segments, duration=9.2)
    assert wins[0].start == 0.0 and wins[-1].end == 9.2
    assert all(a.end == b.start for a, b in itertools.pairwise(wins))
    assert all(MIN_SHOT <= w.end - w.start <= MAX_SHOT for w in wins)
    assert wins[0].text == "a b" and wins[0].end == 2.5  # cut halfway through the pause
    assert {w.text for w in wins[1:]} == {"c"}


def test_match_follows_the_words_and_never_repeats_back_to_back():
    shots = [
        Shot("cat", "m", 0.0, 4.0, "kucing tidur di sofa"),
        Shot("dog", "m", 4.0, 8.0, "anjing berlari di taman"),
        Shot("logo", "m", 8.0, 12.0, "logo channel", filler=True),
    ]
    wins = matching.windows(
        [(0.0, 2.5, "Anjing suka berlari"), (2.6, 5.0, "Kucing suka tidur")], 5.2
    )
    clips = matching.match(wins, shots, {"m": 12.0})
    assert [c.scene_id for c in clips] == ["dog", "cat"]
    assert clips[0].start == 0.0 and clips[-1].end == 5.2
    assert clips[0].end == clips[1].start
    for c in clips:
        assert 0 <= c.source_start < c.source_end <= 12.0


def test_short_clips_merge_into_the_previous_one():
    a = matching.Clip("a", "m", 0.0, 3.0, 0.0, 3.0, "satu", 0)
    b = matching.Clip("b", "m", 5.0, 6.0, 3.0, 4.0, "dua", 1)
    healed = matching.heal([a, b], {"m": 10.0})
    assert len(healed) == 1 and (healed[0].end, healed[0].source_end) == (4.0, 4.0)
    assert healed[0].text == "satu dua"


def test_edit_step_writes_a_timeline_over_the_whole_narration(sample_video):
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        projects.update(s, pid, ProjectUpdate(topic="Warna"))
        media.add(s, pid, str(sample_video))
    assert runner.run(pid) == "done"
    timeline = json.loads((project_dir(pid) / edit.TIMELINE).read_text())
    assert timeline["clips"][0]["start"] == 0.0
    assert timeline["clips"][-1]["end"] == timeline["duration"]


def test_when_only_earlier_footage_is_left_the_last_clip_plays_on():
    shots = [Shot(f"s{i}", "m", i * 3.0, i * 3.0 + 3.0, f"adegan {i}") for i in range(6)]
    segments = [(i * 3.0, i * 3.0 + 2.8, f"kalimat {i}") for i in range(7)]
    clips = matching.match(matching.windows(segments, 21.0), shots, {"m": 18.0})
    starts = [c.source_start for c in clips]
    assert starts == sorted(starts)  # never back in the story
    assert clips[-1].end == 21.0


def test_reorder_swaps_footage_but_keeps_slots(sample_video):
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        mid = media.add(s, pid, str(sample_video)).id
    assert runner.run(pid, end="ingest") == "done"
    client = TestClient(create_app())
    base = f"/api/v1/projects/{pid}/timeline"
    assert client.get(base).json() is None
    assert client.put(base, json={"order": [0]}).status_code == 400  # no timeline yet

    slots = [(0.0, 3.0, "satu", "a", 0.5), (3.0, 4.5, "dua", "b", 2.0)]
    clips = [
        matching.Clip(sc, mid, src, src + 1.0, start, end, text, i)
        for i, (start, end, text, sc, src) in enumerate(slots)
    ]
    (project_dir(pid) / edit.TIMELINE).write_text(
        json.dumps({"duration": 4.5, "clips": [asdict(c) for c in clips]})
    )
    assert client.put(base, json={"order": [0, 0]}).status_code == 400
    out = client.put(base, json={"order": [1, 0]}).json()["clips"]
    assert [(c["scene_id"], c["start"], c["text"]) for c in out] == [
        ("b", 0.0, "satu"),
        ("a", 3.0, "dua"),
    ]
    assert out[0]["source_end"] == 4.0  # 2.0 + a 3 s slot, cut at the end of the 4 s video
    assert out[1]["source_end"] == 2.0  # 0.5 + 1.5
    with session_scope() as s:
        statuses = {r.step: r.status for r in runner.ensure_runs(s, pid)}
    assert (statuses["preview"], statuses["render"]) == ("pending", "pending")

    # A crop correction is saved per clip and travels with the footage when reordered
    clip = f"{base}/clips"
    assert client.patch(f"{clip}/5", json={"position": "left"}).status_code == 404
    assert client.patch(f"{clip}/0", json={"position": "up"}).status_code == 422
    out = client.patch(f"{clip}/0", json={"focus": "process", "position": "left"}).json()["clips"]
    assert (out[0]["focus"], out[0]["position"], out[1]["position"]) == ("process", "left", None)
    out = client.put(base, json={"order": [1, 0]}).json()["clips"]
    assert (out[1]["scene_id"], out[1]["position"]) == ("b", "left")


def test_scenes_picked_by_the_script_open_their_segments():
    # Farm intro first, then the cooking: lines about the grill must not land on the farm
    shots = [Shot(f"s{i}", "m", i * 4.0, i * 4.0 + 4.0, f"adegan {i}") for i in range(20)]
    segments = [(i * 4.0, i * 4.0 + 3.8, f"kalimat {i}") for i in range(4)]
    pinned = {0: "s19", 1: "s12", 2: "s15", 3: "s17"}  # opener shows the ending first
    clips = matching.match(matching.windows(segments, 16.0), shots, {"m": 80.0}, pinned)
    firsts = {}
    for c in clips:
        firsts.setdefault(c.segment, c.scene_id)
    assert firsts == pinned
    assert [c.scene_id for c in clips].count("s19") == 1  # reserved for its own line
