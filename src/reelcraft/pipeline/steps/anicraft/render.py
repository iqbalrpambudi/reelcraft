"""Render the final 1080x1920 Anicraft MP4 synced with Gemini voice-over and copy to render.mp4."""

import shutil

from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.anicraft import engine
from reelcraft.pipeline.steps.anicraft.engine import PROPS
from reelcraft.pipeline.steps.render import OUTPUT


def run(ctx: StepContext) -> None:
    root, name = engine.home(), engine.slug(ctx.project_id)
    engine.run_cli(
        ctx,
        "render",
        name,
        follow=engine.say(15, "Merender video Anicraft…"),
    )
    shutil.copyfile(root / "out" / f"{name}.mp4", ctx.dir / OUTPUT)
    shutil.copyfile(root / "public" / "projects" / name / PROPS, ctx.dir / PROPS)
