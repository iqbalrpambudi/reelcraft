import asyncio
import hashlib
import json
import re
import shutil
from dataclasses import asdict
from itertools import batched
from pathlib import Path

import structlog
from sqlalchemy import select
from sqlalchemy.orm import Session

from reelcraft.ai import framing as ai_framing
from reelcraft.ai.models import vision_model
from reelcraft.core.errors import ReelcraftError
from reelcraft.media import framing, postprocess, render, subtitles
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps import edit, voice
from reelcraft.storage import music, settings
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Media, Project, Scene

OUTPUT, PREVIEW = "render.mp4", "preview.mp4"
FRAMING = "framing.json"  # crop per clip, shared by preview and render
BATCH = 8  # shots per AI request

log = structlog.get_logger(__name__)


def look(s: Session, over: dict[str, str | None] | None = None) -> dict[str, str]:
    """The subtitle and watermark settings; an unsaved value in `over` beats the saved one."""
    over = over or {}
    return {
        k: over.get(k) or settings.get(s, k) or ""
        for k in settings.SPECS
        if k.startswith(("subtitle_", "watermark"))
    }


def _num(v: dict[str, str], key: str, high: int, low: int = 0) -> int:
    if not v[key].isdigit() or not low <= int(v[key]) <= high:
        raise ReelcraftError(f"Setting {key} harus angka {low} sampai {high}, bukan '{v[key]}'")
    return int(v[key])


def karaoke_args(v: dict[str, str]) -> dict:
    """What `subtitles.karaoke` takes after `dest`, from `look`."""
    return {
        "group_size": _num(v, "subtitle_words", 3),
        "size": _num(v, "subtitle_size", 200, 10),
        "position": _num(v, "subtitle_position", 95, 10),
        "outline": _num(v, "subtitle_outline", 20),
        "opacity": _num(v, "subtitle_opacity", 100),
        "text_color": v["subtitle_text_color"],
    }


def mark_of(v: dict[str, str]) -> render.Mark:
    font = v["watermark_font"]
    if re.search(r"['\\:,;\[\]]", font):
        raise ReelcraftError(
            f"Font watermark '{font}' tidak boleh berisi tanda kutip atau : , ; [ ]"
        )
    if v["watermark_position"] not in render.SPOTS:
        raise ReelcraftError(
            f"Posisi watermark '{v['watermark_position']}' tidak dikenal. "
            f"Pilihan: {', '.join(render.SPOTS)}"
        )
    return render.Mark(
        font,
        _num(v, "watermark_size", 200, 10),
        _num(v, "watermark_outline", 20),
        _num(v, "watermark_opacity", 100),
        v["watermark_position"],
    )


def preview(ctx: StepContext) -> None:
    """A quick half-size render, to check the cut before waiting for the full one."""
    _render(ctx, PREVIEW, preview=True)


def run(ctx: StepContext) -> None:
    """The timeline as a 9:16 video with the narration and karaoke subtitles burned in."""
    _render(ctx, OUTPUT, preview=False)


def _render(ctx: StepContext, output: str, preview: bool) -> None:
    timeline_file, timings_file = ctx.dir / edit.TIMELINE, ctx.dir / voice.TIMINGS
    if not timeline_file.is_file() or not timings_file.is_file():
        raise ReelcraftError("Belum ada timeline. Jalankan step edit dulu.")
    timeline = json.loads(timeline_file.read_text())
    with session_scope() as s:
        files = dict(
            s.execute(select(Media.id, Media.file).where(Media.project_id == ctx.project_id)).all()
        )
        scene_ends = dict(
            s.execute(
                select(Scene.id, Scene.end).where(
                    Scene.id.in_({c["scene_id"] for c in timeline["clips"]})
                )
            ).all()
        )
        background = settings.get(s, "background") or "blur"
        post_name = settings.get(s, "post_process") or "subtle"
        v = look(s)
        mark = mark_of(v)
        subscribe = settings.get(s, "subscribe_name")
        project = s.get(Project, ctx.project_id)
        assert project is not None
        mood = project.music
    track = music.pick(mood, ctx.project_id) if mood else None
    if mood and not track:
        raise ReelcraftError(f"Folder musik '{mood}' kosong. Isi {music.music_dir()}/{mood}/")
    render.check_background(background)
    post = postprocess.get(post_name)

    work = ctx.dir / f"{output}.work"  # scratch dir, removed after a successful render
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    subtitles.karaoke(
        json.loads(timings_file.read_text())["segments"],
        v["subtitle_font"],
        v["subtitle_color"],
        work / "subs.ass",
        **karaoke_args(v),
    )
    clips = timeline["clips"]
    sources = []
    for c in clips:
        src = files.get(c["media_id"])
        if not src:
            raise ReelcraftError(
                "Media untuk timeline ini sudah dihapus. Jalankan ulang step edit."
            )
        sources.append(ctx.dir / src)
    frames = _frames(ctx, clips, sources) if background == "smart" else [None] * len(clips)
    base = 40 if background == "smart" else 0
    slots = [c["end"] - c["start"] for c in clips]
    use_xfade = (
        not preview
        and post.transition_duration > 0
        and len(clips) >= 2
        and all(slot > post.transition_duration * 2 for slot in slots)
    )
    chunks = []
    for i, (c, src) in enumerate(zip(clips, sources, strict=True)):
        ctx.progress(base + i * (85 - base) // len(clips), f"Klip {i + 1}/{len(clips)}")
        chunks.append(work / f"{i:04d}.mp4")
        extra_tail = post.transition_duration if (use_xfade and i < len(clips) - 1) else 0.0
        motion_frames = max(1, round((slots[i] + extra_tail) * render.FPS))
        motion = (
            None
            if preview
            else postprocess.motion_filter(
                post,
                ctx.project_id,
                i,
                motion_frames,
                subtitles.WIDTH,
                subtitles.HEIGHT,
                render.FPS,
            )
        )
        raw_end = scene_ends.get(c["scene_id"])
        max_source_end = (
            min(c["source_end"], raw_end - 0.033) if raw_end is not None else c["source_end"]
        )
        render.clip(
            src,
            chunks[-1],
            c["source_start"],
            c["source_end"] - c["source_start"],
            slots[i],
            background,
            preview,
            frames[i],
            motion=motion,
            extra_tail=extra_tail,
            max_source_end=max_source_end,
            zoom=1.15 if c.get("reused") else 1.0,
        )
    ctx.progress(85, "Menggabung klip")
    render.join(chunks, slots, work / "video.mp4", post, ctx.project_id, preview=preview)
    ctx.progress(90, "Subtitle, watermark, suara, dan musik")
    render.finish(
        work,
        ctx.dir / voice.AUDIO,
        track,
        v["watermark"] or None,
        timeline["duration"],
        work / output,
        preview,
        subscribe,
        mark,
        post=post,
    )
    (work / output).replace(ctx.dir / output)  # the old render stays until the new one is whole
    shutil.rmtree(work)


def _frames(ctx: StepContext, clips: list[dict], sources: list[Path]) -> list[framing.Frame]:
    """A crop per clip, cached by footage and narration so preview and render share it."""
    keys = [frame_key(c) for c in clips]
    cache_file = ctx.dir / FRAMING
    cache = json.loads(cache_file.read_text()) if cache_file.is_file() else {}
    todo = [i for i, k in enumerate(keys) if k not in cache]
    if todo:
        ctx.progress(0, "Menilai fokus tiap klip (AI)")
        # A fixed position needs no AI
        focus = _focus(clips, sources, [i for i in todo if not clips[i].get("position")])
        for n, i in enumerate(todo):
            ctx.progress(5 + n * 35 // len(todo), f"Membingkai klip {n + 1}/{len(todo)}")
            c, f = clips[i], focus.get(i)
            regions = [
                framing.Region(r.box[1] / 1000, r.box[3] / 1000, r.weight)
                for r in (f.regions if f else [])
                if len(r.box) == 4
            ]
            frame = framing.plan(
                sources[i],
                c["source_start"],
                c["source_end"] - c["source_start"],
                clips[i].get("focus") or (f.focus if f else None),
                regions,
                clips[i].get("position"),
            )
            cache[keys[i]] = asdict(frame)
        cache_file.write_text(json.dumps({k: cache[k] for k in keys}))
    return [framing.Frame(**cache[k]) for k in keys]


def frame_key(clip: dict) -> str:
    """Cache key of a clip's crop: the footage, its narration and any correction."""
    return (
        f"{clip['media_id']}|{clip['source_start']:.3f}|{clip['source_end']:.3f}|"
        f"{hashlib.sha1(clip['text'].encode()).hexdigest()[:8]}|"
        f"{clip.get('focus') or ''}|{clip.get('position') or ''}"
    )


def _focus(clips: list[dict], sources: list[Path], todo: list[int]) -> dict[int, ai_framing.Focus]:
    """What matters in each shot, per the vision model; empty where it can't say, so the crop
    falls back to the image signals alone."""
    shots = []
    for i in todo:
        c = clips[i]
        image = framing.snapshot(sources[i], (c["source_start"] + c["source_end"]) / 2)
        if image:
            shots.append((i, image, c["text"]))
    if not shots:
        return {}
    try:
        model = vision_model()

        async def ask() -> list[list[ai_framing.Focus | None]]:
            return await asyncio.gather(
                *(
                    ai_framing.focus(model, [(img, text) for _, img, text in b])
                    for b in batched(shots, BATCH)
                )
            )

        answers = [a for batch in asyncio.run(ask()) for a in batch]
    except ReelcraftError as e:
        log.warning("render.framing_ai_failed", error=str(e))
        return {}
    return {i: a for (i, _, _), a in zip(shots, answers, strict=True) if a}
