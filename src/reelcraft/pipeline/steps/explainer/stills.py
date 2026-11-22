"""Validate the storyboard, estimate its timing and render key frames; copied here for the
dashboard, where the user approves them."""

import shutil

from reelcraft.media.tools import require
from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.explainer import engine
from reelcraft.pipeline.steps.explainer.engine import BRIEF, STILLS, STORYBOARD


def run(ctx: StepContext) -> None:
    root, name = engine.home(), engine.slug(ctx.project_id)
    pnpm = require("pnpm")
    engine.run(ctx, [pnpm, "-s", "validate", name], root, engine.say(10, "Memeriksa storyboard…"))
    engine.run(
        ctx, [pnpm, "-s", "props", name, "--estimate"], root, engine.say(20, "Menghitung timing…")
    )
    engine.run(ctx, [pnpm, "-s", "stills", name], root, engine.say(40, "Merender stills…"))
    shutil.rmtree(ctx.dir / STILLS, ignore_errors=True)
    shutil.copytree(root / "public" / "projects" / name / STILLS, ctx.dir / STILLS)
    for file in (STORYBOARD, BRIEF):
        source = root / "projects" / name / file
        if source.is_file():
            shutil.copyfile(source, ctx.dir / file)
