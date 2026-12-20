from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

PROGRESS_CHUNKS = 20
THUMB_WIDTH = 480  # also what the vision model sees


@dataclass(frozen=True)
class Span:
    start: float  # seconds
    end: float


def detect(path: Path, on_progress: Callable[[int], None]) -> list[Span]:
    """Shot boundaries; a video without cuts is one scene.

    Two detectors, their cuts merged. ContentDetector catches hard cuts to a different picture
    (absolute change). AdaptiveDetector catches a spike against its neighbouring frames, which is
    what a jump cut inside one setting is: same background, a score far below ContentDetector's
    threshold yet ~5x the frames around it. Either alone misses cuts (jump cuts, or cuts amid
    fast motion); a missed cut puts another shot inside a scene (bleed), a spurious one only
    makes a scene shorter, so the union is the safe side.
    """
    # Imported here: scenedetect loads OpenCV and PyAV, whose bundled libavdevice copies make
    # macOS print a duplicate-class warning on every CLI command otherwise
    from scenedetect import AdaptiveDetector, ContentDetector, SceneManager, open_video

    video = open_video(str(path))
    manager = SceneManager()
    manager.add_detector(ContentDetector())
    manager.add_detector(AdaptiveDetector(adaptive_threshold=3.0, min_content_val=12))
    total = video.duration.frame_num if video.duration else 0
    chunk = max(total // PROGRESS_CHUNKS, 1)
    # Detect in chunks only to report progress; the manager keeps state across calls
    while total and video.frame_number < total:
        manager.detect_scenes(video, end_time=min(video.frame_number + chunk, total))
        on_progress(video.frame_number * 100 // total)
    return [
        Span(start.seconds, end.seconds)
        for start, end in manager.get_scene_list(start_in_scene=True)
    ]


def thumbnail(video: Path, at: float, dest: Path) -> None:
    import cv2  # see detect

    cap = cv2.VideoCapture(str(video))
    try:
        cap.set(cv2.CAP_PROP_POS_MSEC, at * 1000)
        ok, frame = cap.read()
    finally:
        cap.release()
    if not ok:
        return  # a missing thumbnail is cosmetic; the scene itself is still valid
    h, w = frame.shape[:2]
    dest.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(dest), cv2.resize(frame, (THUMB_WIDTH, h * THUMB_WIDTH // w)))
