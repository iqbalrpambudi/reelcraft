"""CLI for `anicraft-engine`: validate, stills, and render."""

from __future__ import annotations

import ast
import importlib.util
import json
import shutil
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.builder import AnicraftBuildContext, AnicraftBuilder  # noqa: E402
from scripts.mcp_client import AnicraftClient  # noqa: E402


def _project_paths(slug: str) -> tuple[Path, Path]:
    return ROOT / "projects" / slug, ROOT / "public" / "projects" / slug


def validate_project(slug: str) -> dict[str, Any]:
    project_dir, _ = _project_paths(slug)
    board_path = project_dir / "storyboard.json"
    build_path = project_dir / "build.py"
    if not board_path.is_file():
        raise ValueError(f"storyboard.json tidak ditemukan di {project_dir}")
    try:
        board = json.loads(board_path.read_text(encoding="utf-8"))
    except ValueError as e:
        raise ValueError(f"storyboard.json tidak valid: {e}") from e
    scenes = board.get("scenes")
    if not isinstance(scenes, list) or not scenes:
        raise ValueError("storyboard.json harus memiliki daftar 'scenes' yang tidak kosong")
    seen_ids: set[str] = set()
    for idx, sc in enumerate(scenes, 1):
        if not isinstance(sc, dict):
            raise ValueError(f"Scene #{idx} bukan objek JSON")
        sid = str(sc.get("id") or "").strip()
        if not sid:
            raise ValueError(f"Scene #{idx} tidak punya 'id'")
        if sid in seen_ids:
            raise ValueError(f"Id scene duplikat: {sid}")
        seen_ids.add(sid)
        if not str(sc.get("narration") or "").strip():
            raise ValueError(f"Scene '{sid}' tidak punya 'narration'")
        dur = sc.get("duration", 5.0)
        if not isinstance(dur, (int, float)) or dur <= 0:
            raise ValueError(f"Durasi scene '{sid}' harus angka > 0")
    if not build_path.is_file():
        raise ValueError(f"build.py tidak ditemukan di {project_dir}")
    try:
        tree = ast.parse(build_path.read_text(encoding="utf-8"))
    except SyntaxError as e:
        raise ValueError(f"Syntax error di build.py baris {e.lineno}: {e.msg}") from e
    if not any(isinstance(n, ast.FunctionDef) and n.name == "build" for n in tree.body):
        raise ValueError("build.py harus mendefinisikan fungsi `def build(ctx):`")
    return board


def _load_builder_module(build_path: Path, slug: str) -> Any:
    mod_name = f"anicraft_proj_{slug.replace('-', '_')}"
    spec = importlib.util.spec_from_file_location(mod_name, build_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Gagal memuat {build_path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _write_props(
    public_dir: Path, board: dict[str, Any], builder: AnicraftBuilder, timing: dict[str, Any] | None
) -> None:
    fps = int(board.get("fps", 30))
    intervals: list[list[int]] = []
    scenes_out: list[dict[str, Any]] = []
    cursor = 0
    board_by_id = {sc["id"]: sc for sc in board.get("scenes", [])}
    for sc in builder.scenes:
        t_entry = (timing or {}).get("scenes", {}).get(sc.scene_id)
        if t_entry and t_entry.get("words"):
            words = t_entry["words"]
            w_start = round(float(words[0]["start"]) * fps)
            w_end = round(float(words[-1]["end"]) * fps)
            intervals.append([cursor + w_start, cursor + max(w_start + 1, w_end)])
        else:
            intervals.append([cursor, cursor + sc.frames])
        src_sc = board_by_id.get(sc.scene_id, {})
        scenes_out.append(
            {
                "id": sc.scene_id,
                "audio": t_entry.get("file") if t_entry else None,
                "sfx": src_sc.get("sfx", []),
            }
        )
        cursor += sc.frames
    props = {
        "engine": "anicraft",
        "fps": fps,
        "narrationIntervals": intervals,
        "scenes": scenes_out,
    }
    public_dir.mkdir(parents=True, exist_ok=True)
    (public_dir / "props.json").write_text(json.dumps(props, ensure_ascii=False), encoding="utf-8")


def run_build(slug: str, mode: str) -> None:
    board = validate_project(slug)
    project_dir, public_dir = _project_paths(slug)
    timing_path = public_dir / "timing.json"
    timing = json.loads(timing_path.read_text(encoding="utf-8")) if timing_path.is_file() else None
    mod = _load_builder_module(project_dir / "build.py", slug)

    fps = int(board.get("fps", 30))
    width = int(board.get("width", 1080))
    height = int(board.get("height", 1920))
    background = str(board.get("background", "#0f172a"))

    with AnicraftClient() as client:
        builder = AnicraftBuilder(
            client, width=width, height=height, fps=fps, background=background
        )
        builder.new_document()
        ctx = AnicraftBuildContext(
            root=ROOT,
            slug=slug,
            project_dir=project_dir,
            public_dir=public_dir,
            assets_dir=project_dir / "assets",
            storyboard=board,
            mode=mode,
            timing=timing,
            builder=builder,
        )
        mod.build(ctx)

        if mode == "render":
            for sc in builder.scenes:
                if not sc.audio_attached:
                    wav = ctx.scene_audio(sc.scene_id)
                    if wav is not None:
                        builder.attach_scene_audio(sc.index, wav)
            builder.save_project(project_dir / "project.anicraft")
            _write_props(public_dir, board, builder, timing)
            builder.export_video(
                ROOT / "out" / f"{slug}.mp4",
                audio=bool(timing),
                ffmpeg=shutil.which("ffmpeg"),
            )
        else:
            builder.save_project(project_dir / "project.anicraft")
            builder.export_stills(public_dir / "stills")


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if len(args) < 2 or args[0] not in ("validate", "stills", "render"):
        print("Penggunaan: python scripts/cli.py <validate|stills|render> <slug>", file=sys.stderr)
        return 2
    cmd, slug = args[0], args[1]
    try:
        if cmd == "validate":
            validate_project(slug)
            print(f"OK: {slug}")
        else:
            run_build(slug, cmd)
            print(f"DONE ({cmd}): {slug}")
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
