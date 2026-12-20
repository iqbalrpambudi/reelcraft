import asyncio
from pathlib import Path

import structlog
from sqlalchemy import select

from reelcraft.ai import scripting
from reelcraft.ai.models import llm_model, retrying
from reelcraft.core.errors import ReelcraftError
from reelcraft.media.download import about, is_url
from reelcraft.pipeline import matching
from reelcraft.pipeline.context import StepContext
from reelcraft.storage import script
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Media, Project, Scene

log = structlog.get_logger(__name__)

SECONDS = 50  # narration length aimed for: inside the reel standard (qc.render.REEL_SECONDS)
SEC_PER_SHOT = 4.5  # footage the story needs, as the edit cuts it
SHOTS = round(SECONDS / SEC_PER_SHOT)
SEC_PER_LINE = 7.5  # a sentence runs on over a few cuts; its picked shot opens it
LINES = round(SECONDS / SEC_PER_LINE)
LONG_ENOUGH = 2.5  # ideal shot length for carrying a line without excessive cutting
MIN_STORY_SHOT = 1.1  # min usable shot duration (~0.83s after padding) inside a story range
MIN_STORY_SECONDS = 35.0  # minimum cumulative usable footage duration for a story range


def _scene_text(description: str | None, tags: list[str] | None) -> str:
    base = (description or "").strip()
    if not tags:
        return base
    tag_str = ", ".join(t.strip() for t in tags[:5] if t and t.strip())
    return f"{base} ({tag_str})" if tag_str else base


def _ideal_dur_score(dur: float) -> float:
    """Prefer shots in the 2.2-4.5s sweet spot; shorter or excessively long shots score lower."""
    if 2.2 <= dur <= 4.5:
        return 10.0 + min(dur, 3.5)
    if dur < 2.2:
        return dur * 4.0
    return 10.0 - min(dur - 4.5, 5.0) * 0.2


def _valid_anchors(
    raw_anchors: list[int],
    a: int,
    b: int,
    hook_idx: int | None,
    scenes: list[tuple[str, float, float, str]],
    need: int,
) -> list[str]:
    """Keep strictly ascending, unique scene IDs inside [a..b], excluding hook."""
    if need <= 0 or not raw_anchors:
        return []
    seen: set[int] = set()
    kept: list[int] = []
    for idx in raw_anchors:
        if not (a <= idx <= b) or idx == hook_idx or idx in seen:
            continue
        if kept and idx <= kept[-1]:
            return []
        seen.add(idx)
        kept.append(idx)
    if len(kept) != need:
        return []
    # Leave >= 2 trailing scenes before `end` for closing follow-up windows when range has room
    if b - a >= need + 3 and kept[-1] > b - 2:
        floor = kept[-2] if need >= 2 else a - 1
        candidates = [i for i in range(floor + 1, b - 1) if i != hook_idx]
        if candidates:
            kept[-1] = max(candidates, key=lambda i: _ideal_dur_score(scenes[i][2]))
    return [scenes[idx][0] for idx in kept]


def run(ctx: StepContext) -> None:
    """Narration about one subject of the footage: the model picks the story and its opener,
    code picks one shot per line, the model writes the lines. Each line remembers its shot."""
    with session_scope() as s:
        project = s.get(Project, ctx.project_id)
        assert project is not None
        topic, template, instructions = project.topic, project.template, project.instructions
        sources = list(s.scalars(select(Media.source).where(Media.project_id == ctx.project_id)))
        db_scenes = list(
            s.scalars(
                select(Scene)
                .join(Media, Media.id == Scene.media_id)
                .where(Media.project_id == ctx.project_id, Scene.description.is_not(None))
                .order_by(Media.created_at, Scene.position)
            )
        )
    all_scenes = [
        (sc.id, sc.start, sc.end - sc.start, _scene_text(sc.description, sc.tags))
        for sc in db_scenes
    ]
    clean_scenes = [
        (sc.id, sc.start, sc.end - sc.start, _scene_text(sc.description, sc.tags))
        for sc in db_scenes
        if (sc.end - sc.start) >= MIN_STORY_SHOT
        and not matching.is_filler(sc.description, sc.tags)
        and matching.low_quality_reason(sc.description) is None
    ]
    if len(clean_scenes) < LINES:
        clean_scenes = [
            (sc.id, sc.start, sc.end - sc.start, _scene_text(sc.description, sc.tags))
            for sc in db_scenes
            if (sc.end - sc.start) >= 0.8
            and not matching.is_filler(sc.description, sc.tags)
            and matching.low_quality_reason(sc.description) is None
        ]
    scenes = clean_scenes if len(clean_scenes) >= LINES else all_scenes
    if not topic and not scenes:
        raise ReelcraftError(
            "Isi topik project dulu, atau jalankan step tag agar scene terdeskripsi."
        )
    ctx.progress(5, "Membaca judul video sumber")
    source = _source(sources)
    model = llm_model()
    hook = None
    anchors: list[str] = []
    all_ids = [sc.id for sc in db_scenes]
    orig_pos = {sid: idx for idx, sid in enumerate(all_ids)}
    story_ids = all_ids
    if len(scenes) > SHOTS:
        ctx.progress(15, "Memilih satu topik dari footage")
        listing = [(start, desc) for _, start, _, desc in scenes]
        durations = [dur for _, _, dur, _ in scenes]
        story = retrying(
            lambda: asyncio.run(
                scripting.story(
                    model, listing, SHOTS, source, topic, durations=durations, lines=LINES
                )
            )
        )
        a, b = sorted((max(story.start, 0), min(story.end, len(scenes) - 1)))
        # Ensure enough usable scenes and duration without forcing 2.5s+ shots on short-cut footage
        while (a > 0 or b < len(scenes) - 1) and (
            sum(d >= MIN_STORY_SHOT for _, _, d, _ in scenes[a : b + 1]) < LINES
            or sum(d for _, _, d, _ in scenes[a : b + 1] if d >= MIN_STORY_SHOT) < MIN_STORY_SECONDS
        ):
            a, b = max(0, a - 1), min(len(scenes) - 1, b + 1)
        log.info("script.story", start=a, end=b, of=len(scenes), topic=story.topic)
        hook_idx = story.hook if a <= story.hook <= b else None
        hook = scenes[hook_idx][0] if hook_idx is not None else None
        anchors = _valid_anchors(story.anchors, a, b, hook_idx, scenes, LINES - 1)
        # Save contiguous original DB slice so edit stays strictly inside the chosen story
        orig_a = orig_pos[scenes[a][0]]
        orig_b = orig_pos[scenes[b][0]]
        story_ids = all_ids[orig_a : orig_b + 1]
        scenes, topic = scenes[a : b + 1], topic or story.topic
    script.save_story_scenes(ctx.project_id, story_ids)
    shots = pick(scenes, LINES, hook, anchors=anchors)

    ctx.progress(40, "Menulis naskah")
    draft = retrying(
        lambda: asyncio.run(
            scripting.write(
                model,
                topic or "simpulkan dari judul dan daftar gambar",
                template,
                instructions,
                [(start, desc) for _, start, _, desc in shots] or [(0.0, "-")] * LINES,
                source,
                SECONDS,
            )
        )
    )
    segments = [" ".join(seg.split()) for seg in draft.lines if seg.strip()]
    if not segments:
        raise ReelcraftError("AI mengembalikan naskah kosong. Jalankan ulang step ini.")
    # The opener is the hook, so it names the video too
    script.save(ctx.project_id, script.Script(segments[0][:80], segments))
    # A model that added or merged a line would put every later line on the wrong shot
    same = len(segments) == len(shots)
    script.save_picks(
        ctx.project_id, {t: sh[0] for t, sh in zip(segments, shots, strict=True)} if same else {}
    )


def pick(
    scenes: list[tuple[str, float, float, str]],
    n: int,
    hook: str | None,
    anchors: list[str] | None = None,
) -> list[tuple[str, float, float, str]]:
    """The opener first (the model's pick, else the best-duration shot), then either the model's
    validated stage anchors or one shot per equal slice of the story, start to end."""
    if not scenes or n <= 0:
        return []
    by_id = {sc[0]: sc for sc in scenes}
    first = by_id.get(hook or "") or max(scenes, key=lambda sc: _ideal_dur_score(sc[2]))
    if anchors and len(anchors) == n - 1:
        chosen = [by_id[aid] for aid in anchors if aid in by_id and aid != first[0]]
        if len(chosen) == n - 1:
            return [first, *chosen]
    others = [sc for sc in scenes if sc[0] != first[0]]
    if not others:
        return [first]
    m = min(n - 1, len(others))
    # Adaptive duration threshold so short-cut footage never collapses to 2-3 shots
    rest = others
    for threshold in (2.0, 1.2):
        filtered = [sc for sc in others if sc[2] >= threshold]
        if len(filtered) >= m:
            rest = filtered
            break
    pool = rest[:-2] if len(rest) >= m + 2 else rest
    slices = [pool[k * len(pool) // m : (k + 1) * len(pool) // m] for k in range(m)]
    return [first, *(max(part, key=lambda sc: _ideal_dur_score(sc[2])) for part in slices)]


def _source(sources: list[str]) -> str:
    """Title and description of the footage, which say what it is about better than frames."""
    out = []
    for src in sources:
        if not is_url(src):
            out.append(f"Judul video sumber: {Path(src).stem}")
            continue
        try:
            title, description = about(src)
        except Exception as e:  # offline or removed: the frames still tell the story
            log.warning("script.source_unavailable", source=src, error=str(e))
            continue
        out.append(f"Judul video sumber: {title}\nDeskripsi sumber: {description[:600]}")
    return "\n".join(out) + "\n" if out else ""
