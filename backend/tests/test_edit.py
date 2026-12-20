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


def test_when_only_earlier_footage_is_left_it_reuses_smoothly():
    shots = [Shot(f"s{i}", "m", i * 3.0, i * 3.0 + 3.0, f"adegan {i}") for i in range(6)]
    segments = [(i * 3.0, i * 3.0 + 2.8, f"kalimat {i}") for i in range(7)]
    clips = matching.match(matching.windows(segments, 21.0), shots, {"m": 18.0})
    assert clips[-1].end == 21.0
    # Fresh shots stay monotonic before reuse, and no clip is slowed past MAX_SLOWMO
    for c in clips:
        ratio = (c.end - c.start) / max(c.source_end - c.source_start, 0.001)
        assert ratio <= matching.MAX_SLOWMO + 0.03, (c, ratio)
    # Never repeats back-to-back
    assert all(a.scene_id != b.scene_id for a, b in itertools.pairwise(clips))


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


def test_match_never_bleeds_past_scene_bounds():
    # Mirror real short-cut footage: pinned hook is 1.3s for a 2.4s slot, most scenes < 2.0s
    shots = [
        Shot("hook", "m", 20.0, 21.3, "teko selesai berkilau"),
        *[Shot(f"s{i}", "m", i * 1.5, i * 1.5 + 1.5, f"adegan {i}") for i in range(12)],
    ]
    by_id = {s.id: s for s in shots}
    segments = [
        (0.0, 2.4, "kalimat hook pendek"),
        (2.4, 5.2, "kalimat kedua agak panjang"),
        (5.2, 8.0, "kalimat ketiga penutup"),
    ]
    wins = matching.windows(segments, 8.0)
    clips = matching.match(wins, shots, {"m": 25.0}, pinned={0: "hook"})
    assert clips[0].scene_id == "hook"
    assert clips[0].start == 0.0 and clips[-1].end == 8.0
    assert all(a.end == b.start for a, b in itertools.pairwise(clips))
    for c in clips:
        sc = by_id[c.scene_id]
        assert sc.start <= c.source_start < c.source_end <= sc.end, (c, sc)


def test_extend_clamps_to_scene_end():
    c = matching.Clip("s0", "m", 1.0, 3.0, 0.0, 2.0, "satu", 0)
    matching._extend(c, 5.0, "dua", {"m": 10.0}, {"s0": 3.2})
    assert c.end == 5.0
    assert c.source_end == 3.2


def test_word_aware_windows_cut_at_clause_and_scope_text():
    text = "Pertama daun dipetik, lalu dikukus pelan sebelum digiling halus."
    tokens = text.split()
    # 9 words spanning 0.0 -> 8.1s (0.8s word + 0.1s gap, pause after comma)
    words = []
    t = 0.0
    for tok in tokens:
        start = t
        end = t + 0.8
        words.append((start, end, tok))
        t = end + (0.25 if tok.endswith(",") else 0.05)
    duration = words[-1][1]
    wins = matching.windows([(0.0, duration, text)], duration, [words])
    assert len(wins) >= 2
    assert all(a.end == b.start for a, b in itertools.pairwise(wins))
    assert wins[0].text != wins[-1].text
    assert "Pertama" in wins[0].text and "digiling" not in wins[0].text
    assert "digiling" in wins[-1].text
    # Ensure cuts sit cleanly at word boundaries (no duplicated edge word across adjacent windows)
    assert wins[0].text.split()[-1] != wins[1].text.split()[0]


def test_corridor_prevents_zigzag_and_hook_stays_in_story():
    # Feasible corridors: every segment >= 1 has unused scenes before its next pin
    shots = [Shot(f"s{i}", "m", i * 3.0, i * 3.0 + 3.0, f"adegan {i}") for i in range(60)]
    segments = [(i * 6.0, i * 6.0 + 5.8, f"kalimat {i}") for i in range(7)]
    pinned = {0: "s24", 1: "s26", 2: "s31", 3: "s35", 4: "s40", 5: "s44", 6: "s48"}
    wins = matching.windows(segments, 42.0)
    story_shots = shots[24:]
    clips = matching.match(wins, story_shots, {"m": 180.0}, pinned)
    idx_by_id = {s.id: i for i, s in enumerate(shots)}
    # HOOK follow-ups never leak before story start (s24)
    assert all(idx_by_id[c.scene_id] >= 24 for c in clips)
    # seg >= 1 clips are strictly non-decreasing (no spoiler jump + backward pull)
    seq = [idx_by_id[c.scene_id] for c in clips if c.segment >= 1]
    assert seq == sorted(seq), seq

    # Adjacent-pin empty corridor (like test 2's s41->s42): fallback stays near, no far jump
    adj_pinned = {0: "s24", 1: "s41", 2: "s42"}
    adj_wins = matching.windows(segments[:3], 18.0)
    adj_clips = matching.match(adj_wins, story_shots, {"m": 180.0}, adj_pinned)
    seg1_extra = [
        idx_by_id[c.scene_id] for c in adj_clips if c.segment == 1 and c.scene_id != "s41"
    ]
    assert all(abs(i - 41) <= 3 for i in seg1_extra), seg1_extra


def test_fit_accepts_short_shot_for_split_remainder():
    assert matching._fit(1.5, 1.1) >= 1.0
    assert matching._fit(1.0, 1.1) >= 0.9
    assert matching._fit(0.5, 1.1) <= 0.05


def test_heal_preserves_pinned_segment_opener():
    a = matching.Clip("s0", "m", 0.0, 2.5, 0.0, 2.5, "satu", 0)
    b = matching.Clip("s1", "m", 5.0, 6.2, 2.5, 3.8, "dua", 1)
    healed = matching.heal(
        [a, b], {"m": 10.0}, shot_ends={"s0": 4.0, "s1": 6.5}, pinned={0: "s0", 1: "s1"}
    )
    assert [c.scene_id for c in healed] == ["s0", "s1"]


def test_indonesian_morphology_matching():
    assert "panggang" in matching._words("memanggang")
    assert "panggang" in matching._words("dipanggang")
    assert matching._words("memanggang daunnya") & matching._words("daun dipanggang")


def test_preferred_hints_and_ai_match_fallback(monkeypatch):
    from reelcraft.core.errors import ReelcraftError
    from reelcraft.pipeline.context import StepContext
    from reelcraft.pipeline.steps import edit as edit_step
    from reelcraft.storage.models import Media, Scene

    shots = [
        Shot("a", "m", 0.0, 3.0, "orang duduk diam"),
        Shot("b", "m", 3.0, 6.0, "tangan memotong kayu"),
        Shot("c", "m", 6.0, 9.0, "api membakar bara"),
    ]
    wins = [matching.Window(0.0, 2.5, "memulai cerita", 0), matching.Window(2.5, 5.0, "proses", 0)]
    clips = matching.match(wins, shots, {"m": 9.0}, pinned={0: "a"}, preferred={1: "c"})
    assert [c.scene_id for c in clips] == ["a", "c"]

    # edit.run gracefully falls back when LLM fails
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        m = Media(project_id=pid, source="x", status="ready", duration=30.0)
        s.add(m)
        s.flush()
        for i in range(6):
            s.add(
                Scene(
                    media_id=m.id,
                    position=i,
                    start=i * 3.0,
                    end=i * 3.0 + 3.0,
                    description=f"sc {i}",
                )
            )
        runner.ensure_runs(s, pid)
    pdir = project_dir(pid)
    pdir.mkdir(parents=True, exist_ok=True)
    (pdir / "voice.json").write_text(
        json.dumps(
            {
                "duration": 6.0,
                "segments": [
                    {
                        "text": "satu dua tiga empat",
                        "start": 0.0,
                        "end": 6.0,
                        "words": [
                            {"text": "satu", "start": 0.0, "end": 1.0},
                            {"text": "dua", "start": 1.2, "end": 2.4},
                            {"text": "tiga", "start": 2.8, "end": 4.0},
                            {"text": "empat", "start": 4.2, "end": 5.8},
                        ],
                    }
                ],
            }
        )
    )

    def fail_model():
        raise ReelcraftError("offline")

    monkeypatch.setattr(edit_step, "llm_model", fail_model)
    edit_step.run(StepContext(pid, "edit", pdir))
    tl = json.loads((pdir / edit.TIMELINE).read_text())
    assert tl["clips"] and tl["clips"][0]["start"] == 0.0 and tl["clips"][-1]["end"] == 6.0


def test_split_never_creates_flash_under_min_split():
    # A 1.3s shot inside a 2.5s slot must leave >= MIN_SPLIT (0.9s) on both halves
    shots = [
        Shot("short", "m", 0.0, 1.45, "shot pendek"),
        Shot("next", "m", 1.45, 5.0, "shot berikutnya"),
    ]
    wins = [matching.Window(0.0, 2.5, "narasi satu kalimat", 0)]
    clips = matching.match(wins, shots, {"m": 5.0}, pinned={0: "short"})
    assert len(clips) == 2
    assert all(c.end - c.start >= matching.MIN_SPLIT - 1e-6 for c in clips)


def test_micro_cuts_are_not_stretched_and_reuse_prefers_unseen_slice():
    shots = [
        Shot("micro", "m", 0.0, 0.7, "terlalu pendek"),
        Shot("long", "m", 1.0, 8.0, "scene panjang"),
        Shot("a", "m", 8.0, 10.0, "scene a"),
        Shot("b", "m", 10.0, 12.0, "scene b"),
        Shot("c", "m", 12.0, 14.0, "scene c"),
        Shot("d", "m", 14.0, 16.0, "scene d"),
    ]
    wins = [
        matching.Window(0.0, 2.5, "seg 0", 0),
        matching.Window(2.5, 5.0, "seg 1", 1),
        matching.Window(5.0, 7.5, "seg 2", 2),
        matching.Window(7.5, 10.0, "seg 3", 3),
        matching.Window(10.0, 12.5, "seg 4", 4),
        matching.Window(12.5, 15.0, "seg 5", 5),
        matching.Window(15.0, 17.5, "seg 6", 6),
    ]
    clips = matching.match(wins, shots, {"m": 16.0}, pinned={0: "micro"})
    assert "micro" not in {c.scene_id for c in clips}
    for c in clips:
        ratio = (c.end - c.start) / max(c.source_end - c.source_start, 0.001)
        assert ratio <= matching.MAX_SLOWMO + 0.03, (c, ratio)
    long_uses = [c for c in clips if c.scene_id == "long"]
    if len(long_uses) >= 2:
        # Non-overlapping slices of the long scene stay un-zoomed (reused=False)
        assert long_uses[0].source_end <= long_uses[1].source_start + 0.01
        assert long_uses[1].reused is False
