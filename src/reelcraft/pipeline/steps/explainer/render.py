"""Final 1080x1920 video, copied to render.mp4 so publishing works as for reels, with its props
for the render gate's listening check (pauses, SFX level, clicks, loudness)."""

import shutil

from reelcraft.media.tools import require
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.explainer import engine
from reelcraft.pipeline.steps.explainer.engine import PROPS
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
    shutil.copyfile(root / "public" / "projects" / name / PROPS, ctx.dir / PROPS)
