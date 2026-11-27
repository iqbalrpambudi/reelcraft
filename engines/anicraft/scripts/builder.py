"""Builder and build-context helpers driving Anicraft scenes, tweens, stills, and audio."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from scripts.mcp_client import AnicraftClient


@dataclass
class SceneRecord:
    index: int
    scene_id: str
    frames: int
    layers: list[int] = field(default_factory=list)
    audio_attached: bool = False


class AnicraftBuilder:
    """High-level helper that builds multi-scene Anicraft projects over MCP."""

    def __init__(
        self,
        client: AnicraftClient,
        width: int = 1080,
        height: int = 1920,
        fps: int = 30,
        background: str = "#0f172a",
    ) -> None:
        self.client = client
        self.width = width
        self.height = height
        self.fps = fps
        self.background = background
        self.scenes: list[SceneRecord] = []

    def new_document(self) -> None:
        stage = {"fps": self.fps, "width": self.width, "height": self.height}
        self.client.run_script(
            [
                {"command": "file.new", "params": stage},
                {"command": "doc.set_stage", "params": {"background": self.background, **stage}},
            ]
        )

    def begin_scene(self, scene_id: str, frames: int) -> int:
        idx = len(self.scenes)
        if idx == 0:
            self.client.run_script(
                [
                    {"command": "scene.select", "params": {"scene": 0}},
                    {"command": "scene.rename", "params": {"name": scene_id}},
                ]
            )
        else:
            self.client.run_script(
                [
                    {"command": "scene.new", "params": {"name": scene_id}},
                    {"command": "scene.select", "params": {"scene": idx}},
                ]
            )
        self.scenes.append(SceneRecord(index=idx, scene_id=scene_id, frames=frames))
        return idx

    def import_svg(self, path: Path, x: float = 0, y: float = 0) -> int:
        res = self.client.run("file.import", {"path": str(path), "x": x, "y": y})
        layer_id = int(res["result"]["layer"])
        if self.scenes:
            self.scenes[-1].layers.append(layer_id)
        return layer_id

    def import_svgs(self, paths: list[Path]) -> list[int]:
        steps = [
            {"command": "file.import", "params": {"path": str(p), "x": 0, "y": 0}} for p in paths
        ]
        res = self.client.run_script(steps)
        layers = [int(r["layer"]) for r in res["results"]]
        if self.scenes:
            self.scenes[-1].layers.extend(layers)
        return layers

    def extend_scene(self, frames: int, layers: list[int]) -> None:
        if frames > 1 and layers:
            self.client.run("timeline.insert_frame", {"frame": frames - 1, "layers": layers})

    def create_tweens(self, layers: list[int]) -> dict[int, tuple[float, float]]:
        if not layers:
            return {}
        steps: list[dict[str, Any]] = [
            {"command": "timeline.create_motion_tween", "params": {"frame": 0, "layer": layer}}
            for layer in layers
        ]
        for layer in layers:
            steps.append({"command": "motion.info", "params": {"frame": 0, "layer": layer}})
        res = self.client.run_script(steps)
        centers: dict[int, tuple[float, float]] = {}
        for r in res["results"]:
            if "position" in r and "layer" in r:
                px, py = r["position"]
                centers[int(r["layer"])] = (float(px), float(py))
        return centers

    def run_steps(self, steps: list[dict[str, Any]]) -> dict[str, Any]:
        return self.client.run_script(steps) if steps else {"results": []}

    @staticmethod
    def fade_window_steps(
        layer: int, start_f: int, end_f: int, fade: int = 8
    ) -> list[dict[str, Any]]:
        """Opacity 0 -> 100 -> 0 over [start_f, end_f]."""
        s_in = max(0, start_f)
        s_peak = min(end_f, s_in + fade)
        e_start = max(s_peak, end_f - fade)
        keys: list[tuple[int, float]] = []
        if s_in > 0:
            keys.append((0, 0))
        keys.extend([(s_in, 0), (s_peak, 100), (e_start, 100), (end_f, 0)])
        return [
            {
                "command": "motion.set_key",
                "params": {"frame": f, "layer": layer, "property": "alpha", "value": val},
            }
            for f, val in keys
        ]

    @staticmethod
    def pulse_alpha_steps(
        layer: int, total_frames: int, low: float = 25, high: float = 100, step: int = 45
    ) -> list[dict[str, Any]]:
        steps: list[dict[str, Any]] = []
        f, toggle = 0, False
        while f < total_frames - 1:
            val = high if toggle else low
            steps.append(
                {
                    "command": "motion.set_key",
                    "params": {"frame": f, "layer": layer, "property": "alpha", "value": val},
                }
            )
            f += step
            toggle = not toggle
        steps.append(
            {
                "command": "motion.set_key",
                "params": {
                    "frame": max(0, total_frames - 1),
                    "layer": layer,
                    "property": "alpha",
                    "value": low,
                },
            }
        )
        return steps

    @staticmethod
    def camera_zoom_steps(
        frames: int, z0: float = 100.0, z1: float = 103.5, y0: float = 960.0, y1: float = 978.0
    ) -> list[dict[str, Any]]:
        last = max(1, frames - 1)
        return [
            {"command": "camera.add", "params": {}},
            {"command": "timeline.insert_keyframe", "params": {"frame": last}},
            {"command": "camera.set", "params": {"frame": 0, "x": 540, "y": y0, "zoom": z0}},
            {"command": "camera.set", "params": {"frame": last, "x": 540, "y": y1, "zoom": z1}},
            {"command": "timeline.create_tween", "params": {"easing": "ease_in_out", "frame": 0}},
        ]

    def attach_scene_audio(
        self, scene_index: int, wav_path: Path, volume: float = 1.0, frame: int = 0
    ) -> None:
        imp = self.client.run("file.import_to_library", {"path": str(wav_path)})
        sound_id = imp["result"].get("sound") or imp["result"].get("id")
        self.client.run_script(
            [
                {"command": "scene.select", "params": {"scene": scene_index}},
                {"command": "layer.new", "params": {"name": f"audio_{wav_path.stem}"}},
                {
                    "command": "sound.place",
                    "params": {"sound": sound_id, "frame": frame, "sync": "stream"},
                },
                {"command": "layer.set_volume", "params": {"volume": volume}},
            ]
        )
        for sc in self.scenes:
            if sc.index == scene_index:
                sc.audio_attached = True

    def save_project(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.client.run_script(
            [
                {"command": "scene.select", "params": {"scene": 0}},
                {"command": "file.save_as", "params": {"path": str(path), "confirm": True}},
            ]
        )

    def export_stills(self, stills_dir: Path, scale: float = 0.4) -> list[Path]:
        stills_dir.mkdir(parents=True, exist_ok=True)
        steps: list[dict[str, Any]] = []
        exported: list[Path] = []
        for sc in self.scenes:
            frame = max(0, min(sc.frames - 1, sc.frames // 2))
            dest = stills_dir / f"{sc.scene_id}.png"
            exported.append(dest)
            steps.append({"command": "scene.select", "params": {"scene": sc.index}})
            steps.append(
                {
                    "command": "file.export_png",
                    # stills are rendered again after the agent's own run: replace them
                    "params": {"frame": frame, "path": str(dest), "scale": scale, "confirm": True},
                }
            )
        if steps:
            self.client.run_script(steps)
        _make_contact_sheet(exported, stills_dir / "contact-sheet.png")
        return exported

    def export_video(self, mp4_path: Path, audio: bool = True, ffmpeg: str | None = None) -> None:
        mp4_path.parent.mkdir(parents=True, exist_ok=True)
        total_frames = sum(sc.frames for sc in self.scenes)
        params: dict[str, Any] = {
            "path": str(mp4_path),
            "from": 0,
            "to": max(0, total_frames - 1),
            "scale": 1,
            "audio": audio,
            "confirm": True,
        }
        if ffmpeg:
            params["ffmpeg"] = ffmpeg
        self.client.run_script(
            [
                {"command": "scene.select", "params": {"scene": 0}},
                {"command": "file.export_video", "params": params},
            ]
        )


def _make_contact_sheet(images: list[Path], out_path: Path, cols: int = 3) -> None:
    loaded = [cv2.imread(str(p)) for p in images if p.is_file()]
    loaded = [img for img in loaded if img is not None]
    if not loaded:
        return
    cell_w, cell_h, pad = 360, 640, 16
    rows = math.ceil(len(loaded) / cols)
    canvas = np.full(
        (rows * cell_h + (rows + 1) * pad, cols * cell_w + (cols + 1) * pad, 3),
        18,
        dtype=np.uint8,
    )
    for idx, img in enumerate(loaded):
        r, c = divmod(idx, cols)
        resized = cv2.resize(img, (cell_w, cell_h), interpolation=cv2.INTER_AREA)
        y0 = pad + r * (cell_h + pad)
        x0 = pad + c * (cell_w + pad)
        canvas[y0 : y0 + cell_h, x0 : x0 + cell_w] = resized
    cv2.imwrite(str(out_path), canvas)


@dataclass
class AnicraftBuildContext:
    """Passed to `projects/<slug>/build.py:build(ctx)`."""

    root: Path
    slug: str
    project_dir: Path
    public_dir: Path
    assets_dir: Path
    storyboard: dict[str, Any]
    mode: str  # "stills" or "render"
    timing: dict[str, Any] | None
    builder: AnicraftBuilder

    @property
    def fps(self) -> int:
        return int(self.storyboard.get("fps", 30))

    def scene_duration(self, scene_id: str) -> float:
        if self.timing and scene_id in self.timing.get("scenes", {}):
            return float(self.timing["scenes"][scene_id]["duration"])
        for sc in self.storyboard.get("scenes", []):
            if sc.get("id") == scene_id:
                return float(sc.get("duration", 5.0))
        return 5.0

    def scene_frames(self, scene_id: str) -> int:
        return max(1, round(self.scene_duration(scene_id) * self.fps))

    def scene_audio(self, scene_id: str) -> Path | None:
        if self.mode != "render" or not self.timing:
            return None
        entry = self.timing.get("scenes", {}).get(scene_id)
        if not entry or not entry.get("file"):
            return None
        candidate = self.root / "public" / entry["file"]
        return candidate if candidate.is_file() else None
