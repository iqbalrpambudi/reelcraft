import asyncio
import json
import re
from dataclasses import asdict

import structlog
from sqlalchemy import select

from reelcraft.ai import matching as ai_matching
from reelcraft.ai.models import llm_model, retrying
from reelcraft.core.errors import ReelcraftError
from reelcraft.pipeline import matching
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps import voice
from reelcraft.storage import script
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Media, Scene

TIMELINE = "timeline.json"

log = structlog.get_logger(__name__)


def _norm_key(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.lower()))


def run(ctx: StepContext) -> None:
    """Pick a scene for every stretch of narration: the timeline the Render step plays."""
    timings_file = ctx.dir / voice.TIMINGS
    if not timings_file.is_file():
        raise ReelcraftError("Belum ada suara. Jalankan step voice dulu.")
    timings = json.loads(timings_file.read_text())
    with session_scope() as s:
        rows = s.execute(
            select(Scene, Media.duration)
            .join(Media, Media.id == Scene.media_id)
            .where(Media.project_id == ctx.project_id, Media.status == "ready")
            .order_by(Media.created_at, Scene.position)
        ).all()
    if not rows:
        raise ReelcraftError("Belum ada scene. Jalankan step analyze dulu.")
    segments = [(seg["start"], seg["end"], seg["text"]) for seg in timings["segments"]]
    picks = script.load_picks(ctx.project_id)
    picks_norm = {_norm_key(k): v for k, v in picks.items()}
    pinned: dict[int, str] = {}
    for i, (_, _, text) in enumerate(segments):
        sid = picks.get(text) or picks_norm.get(_norm_key(text))
        if sid:
            pinned[i] = sid

    # Scope pool to the chosen story range so HOOK/edit never leak into unrelated intro/outro
    story_ids = script.load_story_scenes(ctx.project_id)
    if story_ids:
        story_set = set(story_ids)
        scoped = [r for r in rows if r[0].id in story_set]
        if len(scoped) >= 3:
            rows = scoped
    elif len(pinned) >= 2:
        row_idx = {sc.id: idx for idx, (sc, _) in enumerate(rows)}
        pin_positions = [row_idx[sid] for sid in pinned.values() if sid in row_idx]
        if pin_positions:
            rows = rows[min(pin_positions) :]

    shots = [
        matching.Shot(
            sc.id,
            sc.media_id,
            sc.start,
            sc.end,
            f"{sc.description or ''} {' '.join(sc.tags or [])}".strip(),
            filler=matching.is_filler(sc.description, sc.tags),
            low_quality=matching.low_quality_reason(sc.description) is not None,
        )
        for sc, _ in rows
    ]
    media_length = {sc.media_id: duration for sc, duration in rows if duration}
    ctx.progress(20, "Membagi narasi per klausa")
    raw_words = [
        [(w["start"], w["end"], w["text"]) for w in seg.get("words", [])]
        for seg in timings["segments"]
    ]
    segment_words = raw_words if any(raw_words) else None
    wins = matching.windows(segments, timings["duration"], segment_words)

    preferred: dict[int, str] = {}
    corridor_map = matching.corridors(wins, shots, pinned)
    unlocked = [
        (i, w.end - w.start, w.segment, w.text, None, corridor_map[i])
        for i, w in enumerate(wins)
        if corridor_map[i][0] < corridor_map[i][1]
    ]
    if unlocked and len(shots) > len(pinned):
        ctx.progress(45, "Memilih scene terbaik dengan AI")
        slots_payload = []
        for i, w in enumerate(wins):
            lo, hi = corridor_map[i]
            locked = lo if lo == hi else None
            slots_payload.append((i, w.end - w.start, w.segment, w.text, locked, (lo, hi)))
        scene_payload = [
            (idx, sh.start, sh.end - sh.start, sh.text)
            for idx, sh in enumerate(shots)
            if not sh.filler
            and (matching._usable(sh)[1] - matching._usable(sh)[0]) >= matching.MIN_USABLE_SHOT
        ]
        try:
            model = llm_model()
            chosen = retrying(
                lambda: asyncio.run(ai_matching.choose(model, slots_payload, scene_payload))
            )
            preferred = {
                win_idx: shots[sc_idx].id
                for win_idx, sc_idx in chosen.items()
                if 0 <= sc_idx < len(shots)
            }
        except ReelcraftError as e:
            log.warning("edit.ai_match_failed", error=str(e))

    ctx.progress(80, "Menyusun timeline")
    clips = matching.match(wins, shots, media_length, pinned, preferred=preferred)
    (ctx.dir / TIMELINE).write_text(
        json.dumps({"duration": timings["duration"], "clips": [asdict(c) for c in clips]})
    )
