import asyncio
from pathlib import Path

import structlog
from sqlalchemy import select

from reelcraft.ai import scripting
from reelcraft.ai.models import llm_model, retrying
from reelcraft.core.errors import ReelcraftError
from reelcraft.media.download import about, is_url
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
LONG_ENOUGH = 2.5  # a shot that can carry one line without a second cut


def run(ctx: StepContext) -> None:
    """Narration about one subject of the footage: the model picks the story and its opener,
    code picks one shot per line, the model writes the lines. Each line remembers its shot."""
    with session_scope() as s:
        project = s.get(Project, ctx.project_id)
        assert project is not None
        topic, template, instructions = project.topic, project.template, project.instructions
        sources = list(s.scalars(select(Media.source).where(Media.project_id == ctx.project_id)))
        scenes = [
            (sc.id, sc.start, sc.end - sc.start, sc.description or "")
            for sc in s.scalars(
                select(Scene)
                .join(Media, Media.id == Scene.media_id)
                .where(Media.project_id == ctx.project_id, Scene.description.is_not(None))
                .order_by(Media.created_at, Scene.position)
            )
        ]
    if not topic and not scenes:
        raise ReelcraftError(
            "Isi topik project dulu, atau jalankan step tag agar scene terdeskripsi."
        )
    ctx.progress(5, "Membaca judul video sumber")
    source = _source(sources)
    model = llm_model()
    hook = None
    if len(scenes) > SHOTS:
        ctx.progress(15, "Memilih satu topik dari footage")
        listing = [(start, desc) for _, start, _, desc in scenes]
        story = retrying(lambda: asyncio.run(scripting.story(model, listing, SHOTS, source, topic)))
        a, b = sorted((max(story.start, 0), min(story.end, len(scenes) - 1)))
        # Too few usable shots for the line count: widen evenly rather than trust the model
        while sum(d >= LONG_ENOUGH for _, _, d, _ in scenes[a : b + 1]) < SHOTS and (
            a > 0 or b < len(scenes) - 1
        ):
            a, b = max(0, a - 1), min(len(scenes) - 1, b + 1)
        log.info("script.story", start=a, end=b, of=len(scenes), topic=story.topic)
        hook = scenes[story.hook][0] if a <= story.hook <= b else None
        scenes, topic = scenes[a : b + 1], topic or story.topic
    shots = pick(scenes, LINES, hook)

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
    scenes: list[tuple[str, float, float, str]], n: int, hook: str | None
) -> list[tuple[str, float, float, str]]:
    """The opener first (the model's pick, else the longest shot), then one shot per equal slice
    of the story, start to end, the longest of each slice."""
    long = [sc for sc in scenes if sc[2] >= LONG_ENOUGH] or scenes
    if not long:
        return []
    first = next((sc for sc in scenes if sc[0] == hook), None) or max(long, key=lambda sc: sc[2])
    rest = [sc for sc in long if sc is not first]
    m = min(n - 1, len(rest))
    slices = [rest[k * len(rest) // m : (k + 1) * len(rest) // m] for k in range(m)]
    return [first, *(max(part, key=lambda sc: min(sc[2], SEC_PER_SHOT)) for part in slices)]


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
