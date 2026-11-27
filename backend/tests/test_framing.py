import cv2
import numpy as np
import pytest

from reelcraft.media import framing
from reelcraft.media.framing import FULL, Region


@pytest.fixture(scope="module")
def subject_right(tmp_path_factory):
    """2 s landscape clip: flat grey, with a detailed, moving patch in the right third."""
    path = tmp_path_factory.mktemp("framing") / "right.mp4"
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter.fourcc(*"mp4v"), 10, (640, 360))
    rng = np.random.default_rng(0)
    for i in range(20):
        frame = np.full((360, 640, 3), 90, np.uint8)
        frame[100:260, 470 + i : 570 + i] = rng.integers(0, 255, (160, 100, 3), np.uint8)
        writer.write(frame)
    writer.release()
    return path


def test_crop_follows_the_subject(subject_right):
    frame = framing.plan(subject_right, 0, 2)
    assert frame.width < 1
    assert frame.start + frame.width >= 0.9  # window reaches the patch at x 0.73-0.92


def test_must_see_regions_beat_the_image_signals(subject_right):
    # The AI says the left side is the point (the narration is about it), not the busy patch
    frame = framing.plan(subject_right, 0, 2, "process", [Region(0.05, 0.25, 3)])
    assert frame.start <= 0.05 and frame.start + frame.width >= 0.25


def test_person_and_work_far_apart_keep_the_whole_frame(subject_right):
    regions = [Region(0.02, 0.12, 2), Region(0.85, 0.95, 3)]  # cook on the left, pan on the right
    assert framing.plan(subject_right, 0, 2, "both", regions) == FULL


def test_a_region_filling_the_shot_still_crops(subject_right):
    assert framing.plan(subject_right, 0, 2, "process", [Region(0.1, 0.95, 3)]).width < 1


def test_a_face_is_never_sliced():
    flat = np.full(framing.N, 1 / framing.N)
    left, _ = framing._place(flat, 0.3, [], [(0.45, 0.55)]) or (-1, 0)
    assert (left <= 0.45 and left + 0.3 >= 0.55) or left + 0.3 <= 0.45 or left >= 0.55
    # When the subject sits half over the face, the window takes the face in whole
    profile = np.zeros(framing.N)
    profile[50:70] = 1
    left, _ = framing._place(profile / profile.sum(), 0.3, [], [(0.5, 0.6)]) or (-1, 0)
    assert left <= 0.5 and left + 0.3 >= 0.6


def test_vertical_footage_is_not_cropped(tmp_path):
    path = tmp_path / "tall.mp4"
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter.fourcc(*"mp4v"), 10, (360, 640))
    for _ in range(10):
        writer.write(np.full((640, 360, 3), 128, np.uint8))
    writer.release()
    assert framing.plan(path, 0, 1) == FULL


def test_a_chosen_position_skips_the_analysis(subject_right):
    left = framing.plan(subject_right, 0, 2, position="left")
    assert (left.start, left.width) == (0.0, pytest.approx(0.75 * 360 / 640))
    right = framing.plan(subject_right, 0, 2, position="right")
    assert right.start + right.width == pytest.approx(1.0)
    assert framing.plan(subject_right, 0, 2, position="full") == FULL


def test_disagreeing_signals_lower_the_confidence():
    left, right = np.zeros(framing.N), np.zeros(framing.N)
    left[10], right[110] = 1, 1
    assert framing._agreement({"a": left, "b": left}, 0.0, 0.3) == 1.0
    assert framing._agreement({"a": left, "b": right}, 0.0, 0.3) == 0.5


def test_unsure_crops_are_flagged_until_corrected(tmp_path):
    from reelcraft.pipeline.qc.render import _unsure_crops
    from reelcraft.pipeline.steps.render import FRAMING, frame_key

    clip = {"media_id": "m", "source_start": 0, "source_end": 2, "text": "x"}
    (tmp_path / FRAMING).write_text(f'{{"{frame_key(clip)}": {{"confidence": 0.3}}}}')
    assert [i.clip for i in _unsure_crops(tmp_path, [clip])] == [0]
    assert _unsure_crops(tmp_path, [{**clip, "position": "left"}]) == []
