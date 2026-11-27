"""Validate storyboard.json + build.py and render key frames for the approval checkpoint."""

import shutil

from reelcraft.pipeline.context import StepContext
from reelcraft.pipeline.steps.anicraft import engine
from reelcraft.pipeline.steps.anicraft.engine import BRIEF, STILLS, STORYBOARD


def run(ctx: StepContext) -> None:
    root, name = engine.home(), engine.slug(ctx.project_id)
    engine.run_cli(ctx, "validate", name, follow=engine.say(10, "Memeriksa storyboard…"))
    rendered = root / "public" / "projects" / name / STILLS
    sheet = rendered / "contact-sheet.png"
    board = root / "projects" / name / STORYBOARD
    build_py = root / "projects" / name / "build.py"
    latest_src = max(
        board.stat().st_mtime,
        build_py.stat().st_mtime if build_py.is_file() else 0.0,
    )
    if not (sheet.is_file() and sheet.stat().st_mtime > latest_src):
        engine.run_cli(ctx, "stills", name, follow=engine.say(40, "Merender stills Anicraft…"))
    shutil.rmtree(ctx.dir / STILLS, ignore_errors=True)
    shutil.copytree(rendered, ctx.dir / STILLS)
    for file in (STORYBOARD, BRIEF):
        source = root / "projects" / name / file
        if source.is_file():
            shutil.copyfile(source, ctx.dir / file)
