"""Final 1080x1920 video, copied to render.mp4 so publishing works as for reels; then a listening
check (pauses, SFX level, clicks, loudness) that fails the step on a problem."""

import json
import shutil

from reelcraft.core.errors import ReelcraftError
from reelcraft.media import qc
from reelcraft.media.tools import require
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.explainer import engine
from reelcraft.pipeline.steps.explainer.engine import QC
from reelcraft.pipeline.steps.render import OUTPUT


def run(ctx: StepContext) -> None:
    root, name = engine.home(), engine.slug(ctx.project_id)
    pnpm = require("pnpm")
    engine.run(ctx, [pnpm, "-s", "props", name], root, engine.say(5, "Menyusun timing dari suara…"))
    # shortcut: the engine prints its render percentage without newlines, so it isn't shown;
    # read the output in chunks if a live percentage is wanted
    engine.run(
        ctx, [pnpm, "-s", "render", name], root, engine.say(10, "Merender video (beberapa menit)…")
    )
    shutil.copyfile(root / "out" / f"{name}.mp4", ctx.dir / OUTPUT)
    ctx.progress(95, "QC audio…")
    props = json.loads((root / "public" / "projects" / name / "props.json").read_text())
    fps = props["fps"]
    speech = [(s / fps, e / fps) for s, e in props["narrationIntervals"]]
    sfx = [x["from"] / fps for sc in props["scenes"] for x in sc["sfx"]]
    issues = qc.check(ctx.dir / OUTPUT, speech, sfx)
    (ctx.dir / QC).write_text(json.dumps(issues, ensure_ascii=False))
    if issues:
        raise ReelcraftError("QC audio gagal:\n- " + "\n- ".join(issues))
