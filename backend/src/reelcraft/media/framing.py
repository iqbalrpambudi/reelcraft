"""Where to crop a landscape clip for a 9:16 frame: several image signals plus, when available,
what an AI said matters in the shot (focus + weighted regions), fused into one column profile."""

import hashlib
import urllib.request
from dataclasses import dataclass
from itertools import pairwise
from pathlib import Path

import cv2
import numpy as np
import structlog

from reelcraft.core.config import get_settings

log = structlog.get_logger(__name__)

N = 128  # columns in a profile
SAMPLES = 8  # frames read per clip
# Source window widths as width/height, narrowest first; none fitting = the whole frame
ASPECTS = (9 / 16, 3 / 4, 1.0)
KEEP = 0.7  # share of the fused profile a window must hold
PAN = 0.25  # subject shift (share of frame width) between halves that earns a pan
SURE = 0.5  # share of signals that must agree with a window; below, a wider one is taken
# Signal weights per focus; None = no AI answer. Faces only lead when the person is the point.
WEIGHTS: dict[str | None, dict[str, float]] = {
    None: {"saliency": 0.2, "sharpness": 0.3, "motion": 0.3, "faces": 0.2},
    "process": {"ai": 0.45, "sharpness": 0.25, "motion": 0.2, "saliency": 0.1},
    "both": {"ai": 0.4, "faces": 0.2, "sharpness": 0.2, "motion": 0.2},
    "person": {"faces": 0.5, "ai": 0.3, "sharpness": 0.2},
}
FACE_URL = (
    "https://github.com/opencv/opencv_zoo/raw/main/models/"
    "face_detection_yunet/face_detection_yunet_2023mar.onnx"
)
FACE_SHA256 = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"


@dataclass(frozen=True)
class Region:
    x0: float  # share of frame width, 0-1
    x1: float
    weight: int  # 3 must be seen, 2 important, 1 nice to have


@dataclass(frozen=True)
class Frame:
    """Crop window as shares of the source width: left edge at the start and at the end of the
    clip (equal unless it pans) and width. width 1 = no crop. confidence: share of the signals
    whose own best window agrees with this one."""

    start: float
    end: float
    width: float
    confidence: float = 1.0


FULL = Frame(0.0, 0.0, 1.0)


def plan(
    src: Path,
    start: float,
    length: float,
    focus: str | None = None,
    regions: list[Region] | None = None,
    position: str | None = None,
) -> Frame:
    """Crop for the clip. `position` (left, center, right, full) is a person's choice and
    skips the analysis."""
    frames = _sample(src, start, length, 1 if position else SAMPLES)
    if not frames:
        return FULL
    h, w = frames[0].shape[:2]
    if w / h <= 9 / 16 + 0.01 or position == "full":  # already vertical, or asked for whole
        return FULL
    if position:
        width = min(ASPECTS[1] * h / w, 1.0)
        x = {"left": 0.0, "center": (1 - width) / 2, "right": 1 - width}[position]
        return Frame(x, x, width)
    grays = [cv2.cvtColor(f, cv2.COLOR_BGR2GRAY) for f in frames]
    faces = _faces(frames)
    regions = regions or []
    # Must-see regions the window has to contain; for a person shot that includes the people
    must = [(r.x0, r.x1) for r in regions if r.weight >= (2 if focus in ("both", "person") else 3)]

    def fused(part: list[np.ndarray]) -> tuple[np.ndarray, dict[str, np.ndarray]]:
        signals = {
            "saliency": _norm(sum((_saliency(g) for g in part), np.zeros(N))),
            "sharpness": _norm(sum((_sharpness(g) for g in part), np.zeros(N))),
            "motion": _norm(sum((_motion(a, b) for a, b in pairwise(part)), np.zeros(N))),
            "faces": _norm(_spans([(x0, x1, 1) for x0, x1 in faces])),
            "ai": _norm(_spans([(r.x0, r.x1, r.weight) for r in regions])),
        }
        weights = WEIGHTS.get(focus, WEIGHTS[None])
        mix = sum((wt * signals[name] for name, wt in weights.items()), np.zeros(N))
        return _norm(mix * _CENTRE), {n: p for n, p in signals.items() if p.any()}

    mix, signals = fused(grays)
    aspects = ASPECTS
    while True:
        choice = _window(mix, h / w, must, faces, aspects)
        if choice is None:
            return FULL  # nothing narrower holds the subject: keep it whole over the blur
        x, width = choice
        sure = _agreement(signals, x, width)
        # Signals pulling different ways: a wider window is less likely to miss the point
        aspects = tuple(a for a in aspects if a * h / w > width + 1e-6)
        if sure >= SURE or not aspects:
            break
    if sure < SURE and width < 1:
        return Frame(0.0, 0.0, 1.0, sure)
    half = len(grays) // 2
    a = _place(fused(grays[: half + 1])[0], width, must, faces)
    b = _place(fused(grays[half:])[0], width, must, faces)
    if a and b and abs(a[0] - b[0]) > PAN:
        return Frame(a[0], b[0], width, sure)
    return Frame(x, x, width, sure)


_CENTRE = np.exp(-(((np.arange(N) - (N - 1) / 2) / (N / 2)) ** 2) / 0.5)  # mild pull to the middle


def _window(
    profile: np.ndarray,
    h_over_w: float,
    must: list,
    faces: list,
    aspects: tuple[float, ...] = ASPECTS,
) -> tuple[float, float] | None:
    """Left edge and width of the narrowest window that holds KEEP of the profile."""
    for aspect in aspects:
        width = min(aspect * h_over_w, 1.0)
        best = _place(profile, width, must, faces)
        if best and best[1] >= KEEP:
            return best[0], width
    return None


def _place(
    profile: np.ndarray,
    width: float,
    must: list[tuple[float, float]],
    faces: list[tuple[float, float]],
) -> tuple[float, float] | None:
    """Best left edge for a window of `width` and the share of `profile` it holds. It must contain
    the `must` regions and must not slice a face; the face rule gives way if nothing satisfies it.
    A region wider than the window (a bowl filling the shot) only needs its middle in view."""
    win = max(1, round(N * width))
    sums = np.convolve(profile, np.ones(win), "valid")
    lefts = np.arange(len(sums)) / N
    ok = np.ones(len(sums), bool)
    if must:
        fit = [_middle(x0, x1, 0.8 * width) for x0, x1 in must]
        span = min(x0 for x0, _ in fit), max(x1 for _, x1 in fit)
        ok &= (lefts <= span[0] + 1e-6) & (lefts + width >= span[1] - 1e-6)
    if not ok.any():
        return None
    uncut = ok.copy()
    for x0, x1 in faces:
        inside = (lefts <= x0) & (lefts + width >= x1)
        outside = (lefts + width <= x0) | (lefts >= x1)
        uncut &= inside | outside
    if uncut.any():
        ok = uncut
    i = int(np.argmax(np.where(ok, sums, -1)))
    return float(min(lefts[i], 1 - width)), float(sums[i])


def _agreement(signals: dict[str, np.ndarray], x: float, width: float) -> float:
    """Share of the signals whose own best window of this width is centred inside [x, x+width]."""
    if not signals:
        return 1.0
    win = max(1, round(N * width))
    centres = [
        (np.argmax(np.convolve(p, np.ones(win), "valid")) + win / 2) / N for p in signals.values()
    ]
    return sum(x <= c <= x + width for c in centres) / len(centres)


def _middle(x0: float, x1: float, most: float) -> tuple[float, float]:
    centre, half = (x0 + x1) / 2, min(x1 - x0, most) / 2
    return centre - half, centre + half


def _sample(src: Path, start: float, length: float, count: int) -> list[np.ndarray]:
    cap = cv2.VideoCapture(str(src))
    frames = []
    for t in np.linspace(start, start + max(length - 0.05, 0), count):
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, frame = cap.read()
        if ok:
            frames.append(frame)
    cap.release()
    return frames


def _norm(p: np.ndarray) -> np.ndarray:
    p = np.maximum(p, 0)
    total = p.sum()
    return p / total if total > 0 else p


def _spans(spans: list[tuple[float, float, float]]) -> np.ndarray:
    out = np.zeros(N)
    for x0, x1, weight in spans:
        a = int(np.clip(x0, 0, 1) * N)
        out[a : max(int(np.clip(x1, 0, 1) * N), a + 1)] += weight
    return out


def _saliency(gray: np.ndarray) -> np.ndarray:
    """Spectral residual (Hou & Zhang 2007): what stands out from the rest of the image."""
    small = cv2.resize(gray, (N, 72)).astype(np.float32)
    f = np.fft.fft2(small)
    log_amp = np.log(np.abs(f) + 1e-6)
    residual = log_amp - cv2.blur(log_amp, (3, 3))
    sal = np.abs(np.fft.ifft2(np.exp(residual + 1j * np.angle(f)))) ** 2
    return cv2.GaussianBlur(sal, (9, 9), 2.5).sum(axis=0)


def _sharpness(gray: np.ndarray) -> np.ndarray:
    """Fine detail: the subject is in focus, a shallow-depth background is not."""
    lap = np.abs(cv2.Laplacian(cv2.resize(gray, (512, 288)), cv2.CV_32F))
    return cv2.resize(cv2.GaussianBlur(lap, (0, 0), 6), (N, 72)).sum(axis=0) ** 1.5


def _motion(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Optical flow, minus the median so a camera pan doesn't count as action."""
    a, b = cv2.resize(a, (320, 180)), cv2.resize(b, (320, 180))
    flow = cv2.calcOpticalFlowFarneback(a, b, None, 0.5, 3, 15, 3, 5, 1.2, 0)  # type: ignore[arg-type]
    mag = np.linalg.norm(flow, axis=2)
    return cv2.resize(np.maximum(mag - np.median(mag), 0), (N, 72)).sum(axis=0)


def _faces(frames: list[np.ndarray]) -> list[tuple[float, float]]:
    """Face spans (share of width) across the sampled frames; empty if the model is unavailable."""
    model = _face_model()
    if model is None:
        return []
    h, w = frames[0].shape[:2]
    size = (640, round(640 * h / w))
    detector = cv2.FaceDetectorYN.create(str(model), "", size, 0.7)
    spans = []
    for frame in frames:
        _, found = detector.detect(cv2.resize(frame, size))
        for face in found if found is not None else []:
            x, fw = float(face[0]), float(face[2])
            spans.append((max(x / size[0], 0.0), min((x + fw) / size[0], 1.0)))
    return spans


def _face_model() -> Path | None:
    """YuNet (227 KB), fetched once into the data dir and checked against its hash."""
    path = get_settings().data_dir / "models" / "face_detection_yunet_2023mar.onnx"
    if path.is_file():
        return path
    try:
        with urllib.request.urlopen(FACE_URL, timeout=30) as res:
            data = res.read()
    except OSError as e:
        log.warning("framing.face_model_unavailable", error=str(e))
        return None
    if hashlib.sha256(data).hexdigest() != FACE_SHA256:
        log.warning("framing.face_model_bad_hash")
        return None
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return path


def snapshot(src: Path, at: float, width: int = 768) -> bytes | None:
    """A JPEG of the frame at `at` s, for an AI to look at."""
    cap = cv2.VideoCapture(str(src))
    cap.set(cv2.CAP_PROP_POS_MSEC, at * 1000)
    ok, frame = cap.read()
    cap.release()
    if not ok:
        return None
    h, w = frame.shape[:2]
    ok, jpg = cv2.imencode(".jpg", cv2.resize(frame, (width, round(width * h / w))))
    return jpg.tobytes() if ok else None
