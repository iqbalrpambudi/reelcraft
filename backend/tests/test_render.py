import re
import subprocess

import pysubs2
import pytest

from reelcraft.core.errors import ReelcraftError
from reelcraft.media import render, subtitles
from reelcraft.media.probe import probe
from reelcraft.pipeline import runner
from reelcraft.pipeline.steps.render import FRAMING, OUTPUT, PREVIEW
from reelcraft.services import media, projects
from reelcraft.services.projects import ProjectCreate, ProjectUpdate
from reelcraft.storage import music, settings
from reelcraft.storage.db import session_scope
from reelcraft.storage.files import project_dir

WORDS = [
    {"text": w, "start": i * 0.5, "end": i * 0.5 + 0.4}
    for i, w in enumerate(["satu", "dua", "tiga", "{empat}"])
]


def test_karaoke_shows_one_white_word_by_default(tmp_path):
    subtitles.karaoke([{"words": WORDS}], "Arial", "#FFE600", tmp_path / "s.ass")
    events = pysubs2.load(str(tmp_path / "s.ass")).events
    assert [e.text for e in events] == ["SATU", "DUA", "TIGA", "EMPAT"]  # no colour override
    with pytest.raises(ReelcraftError, match="1 sampai 3"):
        subtitles.karaoke([], "Arial", "#FFE600", tmp_path / "s.ass", 4)


def test_karaoke_groups_words_and_highlights_the_spoken_one(tmp_path):
    subtitles.karaoke([{"words": WORDS}], "Arial", "#FFE600", tmp_path / "s.ass", 3)
    events = pysubs2.load(str(tmp_path / "s.ass")).events
    assert len(events) == 4  # one per word
    assert events[0].text.startswith(r"{\c&H00E6FF&") and "DUA TIGA" in events[0].text
    assert r"\fscx" not in events[0].text  # highlighted by colour only, no pop
    assert events[0].end == events[1].start == 500  # no blink between words of a group
    assert events[3].plaintext == "EMPAT"  # the fourth word opens a new group, braces dropped
    with pytest.raises(ReelcraftError, match="#RRGGBB"):
        subtitles.karaoke([], "Arial", "kuning", tmp_path / "s.ass")


def test_background_must_be_known():
    for ok in ("blur", "cover", "#101010"):
        render.check_background(ok)
    with pytest.raises(ReelcraftError, match="blur, cover"):
        render.check_background("hijau")


@pytest.mark.parametrize("background", ["smart", "blur", "#000000"])
def test_pipeline_renders_a_vertical_video_with_the_narration(sample_video, background):
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        projects.update(s, pid, ProjectUpdate(topic="Warna"))
        media.add(s, pid, str(sample_video))
        settings.put(s, "background", background)
        settings.put(s, "watermark", "@reelcraft: 100%")  # ':' and '%' are special in drawtext
        settings.put(s, "subscribe_name", "Reelcraft: 100% fakta")
    status = runner.run(pid)
    with session_scope() as s:
        errors = [r.error for r in runner.ensure_runs(s, pid) if r.error]
    assert status == "done", errors
    info = probe(project_dir(pid) / OUTPUT)
    assert (info.width, info.height) == (1080, 1920)
    assert info.duration == pytest.approx(1.0, abs=0.1)  # the narration, not the 4 s source
    assert probe(project_dir(pid) / PREVIEW).width == 540
    assert sorted(p.name for p in project_dir(pid).iterdir() if p.suffix == ".work") == []
    # smart: the AI's focus is asked once and the crop cached for the next render
    assert (project_dir(pid) / FRAMING).is_file() == (background == "smart")


def _track(mood: str, seconds: float = 0.4) -> None:
    folder = music.music_dir() / mood
    folder.mkdir(parents=True, exist_ok=True)
    tone = f"sine=frequency=220:duration={seconds}"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", tone, str(folder / "a.wav")], check=True
    )


def test_music_moods_are_folders_with_tracks():
    _track("tenang")
    (music.music_dir() / "kosong").mkdir()
    assert music.moods() == ["tenang"]
    assert music.pick("tenang", "p1") == music.pick("tenang", "p1")
    assert music.pick("../tenang", "p1") == music.pick("tenang", "p1")  # stays inside music/


def test_music_is_validated_and_only_reopens_render(sample_video):
    _track("tenang")
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
        projects.update(s, pid, ProjectUpdate(topic="Warna"))
        media.add(s, pid, str(sample_video))
    assert runner.run(pid) == "done"
    with session_scope() as s:
        with pytest.raises(ReelcraftError, match="tidak ada"):
            projects.update(s, pid, ProjectUpdate(music="nope"))
        projects.update(s, pid, ProjectUpdate(music="tenang"))
        statuses = {r.step: r.status for r in runner.ensure_runs(s, pid)}
    assert statuses["edit"] == "done" and statuses["render"] == "pending"
    assert runner.run(pid) == "done"  # a 0.4 s track loops under the 1 s narration
    assert probe(project_dir(pid) / OUTPUT).duration == pytest.approx(1.0, abs=0.1)


def _pixels(video, t: float, crop: str) -> bytes:
    return subprocess.run(
        [
            *("ffmpeg", "-v", "error", "-ss", str(t), "-i", str(video), "-frames:v", "1"),
            *("-vf", f"crop={crop},format=gray", "-f", "rawvideo", "-"),
        ],
        capture_output=True,
        check=True,
    ).stdout


def test_watermark_hops_between_spots(tmp_path):
    seconds = render.WATERMARK_HOP * 2
    lavfi = ["ffmpeg", "-v", "error", "-f", "lavfi", "-i"]
    subprocess.run(
        [*lavfi, f"color=c=gray:s=540x960:d={seconds}", str(tmp_path / "video.mp4")], check=True
    )
    subprocess.run([*lavfi, f"sine=d={seconds}", str(tmp_path / "voice.wav")], check=True)
    subtitles.karaoke([], "Arial", "#FFE600", tmp_path / "subs.ass")
    render.finish(tmp_path, tmp_path / "voice.wav", None, "@mark", seconds, tmp_path / "o.mp4")
    top_left = "120:50:0:0"  # a plain grey crop has one or two shades; text adds more
    assert len(set(_pixels(tmp_path / "o.mp4", 1, top_left))) > 3
    assert len(set(_pixels(tmp_path / "o.mp4", render.WATERMARK_HOP + 1, top_left))) <= 3


def test_finish_brings_quiet_narration_to_minus_14_lufs(tmp_path):
    lavfi = ["ffmpeg", "-v", "error", "-f", "lavfi", "-i"]
    subprocess.run([*lavfi, "color=c=gray:s=540x960:d=4", str(tmp_path / "video.mp4")], check=True)
    subprocess.run([*lavfi, "sine=d=4,volume=0.05", str(tmp_path / "voice.wav")], check=True)
    subtitles.karaoke([], "Arial", "#FFE600", tmp_path / "subs.ass")
    render.finish(tmp_path, tmp_path / "voice.wav", None, None, 4, tmp_path / "o.mp4")
    report = subprocess.run(
        ["ffmpeg", "-i", str(tmp_path / "o.mp4"), "-af", "ebur128", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=True,
    ).stderr
    lufs = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", report)[-1])
    assert lufs == pytest.approx(-14, abs=1.5)


def test_karaoke_style_reaches_the_ass_file(tmp_path):
    subtitles.karaoke(
        [{"words": WORDS}], "Arial", "#FFE600", tmp_path / "s.ass",
        size=90, outline=7, opacity=50, text_color="#00FF00",
    )  # fmt: skip
    style = pysubs2.load(str(tmp_path / "s.ass")).styles["Default"]
    assert (style.fontsize, style.outline) == (90, 7)
    assert (style.primarycolor.g, style.primarycolor.a) == (255, 128)  # 50% opaque


def test_style_preview_uses_unsaved_values_and_rejects_bad_ones():
    from fastapi.testclient import TestClient

    from reelcraft.api.app import create_app

    client = TestClient(create_app())
    ok = client.post(
        "/api/v1/settings/style-preview", json={"watermark": "@mark", "subtitle_size": "90"}
    )
    assert ok.status_code == 200 and ok.content.startswith(b"\x89PNG")
    bad = client.post("/api/v1/settings/style-preview", json={"watermark_opacity": "150"})
    assert bad.status_code == 400 and "watermark_opacity" in bad.json()["detail"]
    bad = client.post("/api/v1/settings/style-preview", json={"watermark_font": "A'b"})
    assert bad.status_code == 400


def test_bundled_fonts_are_drawn(tmp_path):
    def png(font: str) -> bytes:
        work = tmp_path / font.replace(" ", "")
        work.mkdir()
        subtitles.karaoke(render.SAMPLE, font, "#FFE600", work / "subs.ass")
        render.still(work, work / "o.png", "@mark", render.Mark(font))
        return (work / "o.png").read_bytes()

    assert len({png(f) for f in ("Arial", "Plus Jakarta Sans", "Montserrat", "Oswald")}) == 4


def test_font_suggestions_include_every_bundled_font():
    from reelcraft.media import fonts

    assert set(fonts.BUNDLED) <= set(settings.FONTS)


def test_subtitle_position_sets_the_bottom_margin(tmp_path):
    subtitles.karaoke([], "Arial", "#FFE600", tmp_path / "s.ass", position=50)
    assert pysubs2.load(str(tmp_path / "s.ass")).styles["Default"].marginv == 960


def test_fixed_watermark_stays_put_and_unknown_spot_is_rejected(tmp_path):
    from reelcraft.pipeline.steps.render import look, mark_of

    seconds = render.WATERMARK_HOP * 2
    lavfi = ["ffmpeg", "-v", "error", "-f", "lavfi", "-i"]
    subprocess.run(
        [*lavfi, f"color=c=gray:s=540x960:d={seconds}", str(tmp_path / "video.mp4")], check=True
    )
    subprocess.run([*lavfi, f"sine=d={seconds}", str(tmp_path / "voice.wav")], check=True)
    subtitles.karaoke([], "Arial", "#FFE600", tmp_path / "subs.ass")
    mark = render.Mark(position="top-right")
    render.finish(
        tmp_path, tmp_path / "voice.wav", None, "@mark", seconds, tmp_path / "o.mp4", mark=mark
    )
    top_right = "120:50:420:0"
    for t in (1, render.WATERMARK_HOP + 1):  # a hopping mark would have left by the second
        assert len(set(_pixels(tmp_path / "o.mp4", t, top_right))) > 3
    with session_scope() as s, pytest.raises(ReelcraftError, match="Posisi watermark"):
        mark_of(look(s, {"watermark_position": "bottom"}))


@pytest.mark.parametrize("preset_name", ["subtle", "cinematic"])
def test_postprocess_multiclip_keeps_duration_and_strips_metadata(tmp_path, preset_name):
    import json

    from reelcraft.media import postprocess

    src = tmp_path / "source.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=s=640x360:d=10:r=30",
            "-metadata",
            "title=SourceTitle",
            "-metadata",
            "comment=SourceComment",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
            str(src),
        ],
        check=True,
    )
    preset = postprocess.get(preset_name)
    slots = [2.0, 2.2, 2.0]
    total = sum(slots)
    voice = tmp_path / "voice.wav"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"sine=d={total}", str(voice)], check=True
    )
    work = tmp_path / "work"
    work.mkdir()
    subtitles.karaoke([], "Arial", "#FFE600", work / "subs.ass")
    chunks = []
    for i, slot in enumerate(slots):
        chunk = work / f"{i:04d}.mp4"
        extra = preset.transition_duration if i < len(slots) - 1 else 0.0
        frames = max(1, round((slot + extra) * render.FPS))
        motion = postprocess.motion_filter(
            preset, "proj-1", i, frames, subtitles.WIDTH, subtitles.HEIGHT, render.FPS
        )
        render.clip(
            src,
            chunk,
            i * 2.5,
            slot,
            slot,
            "cover",
            motion=motion,
            extra_tail=extra,
        )
        chunks.append(chunk)
    render.join(chunks, slots, work / "video.mp4", preset, "proj-1")
    out = work / "out.mp4"
    render.finish(work, voice, None, None, total, out, post=preset)
    info = probe(out)
    assert (info.width, info.height) == (1080, 1920)
    assert info.duration == pytest.approx(total, abs=0.15)
    raw = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format_tags", "-of", "json", str(out)],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    tags = json.loads(raw).get("format", {}).get("tags", {})
    assert "title" not in tags and "comment" not in tags


def test_postprocess_preview_skips_transitions_and_keeps_duration(tmp_path):
    from reelcraft.media import postprocess

    src = tmp_path / "source.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=s=640x360:d=6:r=30",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
            str(src),
        ],
        check=True,
    )
    slots = [2.0, 2.0]
    total = sum(slots)
    voice = tmp_path / "voice.wav"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"sine=d={total}", str(voice)], check=True
    )
    work = tmp_path / "work"
    work.mkdir()
    subtitles.karaoke([], "Arial", "#FFE600", work / "subs.ass")
    chunks = []
    for i, slot in enumerate(slots):
        chunk = work / f"{i:04d}.mp4"
        render.clip(src, chunk, i * 2.0, slot, slot, "cover", preview=True)
        chunks.append(chunk)
    render.join(chunks, slots, work / "video.mp4", postprocess.SUBTLE, "proj-1", preview=True)
    out = work / "preview.mp4"
    render.finish(work, voice, None, None, total, out, preview=True, post=postprocess.SUBTLE)
    info = probe(out)
    assert (info.width, info.height) == (540, 960)
    assert info.duration == pytest.approx(total, abs=0.15)


def test_clip_extra_tail_clamped_to_max_source_end_holds_last_frame(tmp_path):
    # Source is pure black for 0..1s and pure white for 1..2s.
    # Clamping max_source_end=0.95 with extra_tail=0.25 must keep the tail black, never white.
    src = tmp_path / "bw.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=320x180:d=1:r=30",
            "-f",
            "lavfi",
            "-i",
            "color=c=white:s=320x180:d=1:r=30",
            "-filter_complex",
            "[0:v][1:v]concat=n=2:v=1[v]",
            "-map",
            "[v]",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
            str(src),
        ],
        check=True,
    )
    out = tmp_path / "clip.mp4"
    render.clip(
        src, out, 0.0, 0.9, 0.9, "cover", preview=True, extra_tail=0.25, max_source_end=0.95
    )
    assert probe(out).duration == pytest.approx(1.15, abs=0.08)
    tail_px = _pixels(out, 1.08, "16:16:0:0")
    assert max(tail_px) < 30  # held black frame, never bled into the white shot at 1.0s


def test_clip_zoom_keeps_output_dimensions(tmp_path):
    src = tmp_path / "src.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=s=640x360:d=2:r=30",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-pix_fmt",
            "yuv420p",
            str(src),
        ],
        check=True,
    )
    out = tmp_path / "zoomed.mp4"
    render.clip(src, out, 0.0, 1.0, 1.0, "cover", preview=True, zoom=1.15)
    info = probe(out)
    assert (info.width, info.height) == (540, 960)
    assert info.duration == pytest.approx(1.0, abs=0.08)
