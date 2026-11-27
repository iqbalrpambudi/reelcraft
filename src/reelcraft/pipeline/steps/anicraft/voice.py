"""Synthesize one-take Gemini TTS aligned per scene for Anicraft projects."""

from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.anicraft import engine
from reelcraft.pipeline.steps.explainer.voice import synthesize_for


def run(ctx: StepContext) -> None:
    synthesize_for(ctx, engine.home(), engine.slug(ctx.project_id))
