from itertools import pairwise

import pytest

from reelcraft.core.errors import ReelcraftError
from reelcraft.media import postprocess


def test_get_presets_and_rejects_unknown():
    assert postprocess.get("off") is postprocess.OFF
    assert postprocess.get("subtle") is postprocess.SUBTLE
    assert postprocess.get("cinematic") is postprocess.CINEMATIC
    with pytest.raises(ReelcraftError, match="off, subtle, cinematic"):
        postprocess.get("extreme")


def test_motion_filter_is_deterministic_and_non_repeating():
    assert postprocess.motion_filter(postprocess.OFF, "p1", 0, 60, 1080, 1920, 30) is None
    for preset in (postprocess.SUBTLE, postprocess.CINEMATIC):
        first = postprocess.motion_filter(preset, "proj-a", 0, 60, 1080, 1920, 30)
        assert first == postprocess.motion_filter(preset, "proj-a", 0, 60, 1080, 1920, 30)
        assert first is not None
        assert "scale=1620:2880" in first and "d=1:s=1080x1920:fps=30" in first
        filters = [
            postprocess.motion_filter(preset, "proj-a", i, 60, 1080, 1920, 30) for i in range(12)
        ]
        assert all(a != b for a, b in pairwise(filters))


def test_transition_name_is_deterministic_and_non_repeating():
    assert postprocess.transition_name(postprocess.OFF, "p1", 0) is None
    assert postprocess.transition_name(postprocess.SUBTLE, "p1", 0) == "fade"
    names = [postprocess.transition_name(postprocess.CINEMATIC, "proj-b", i) for i in range(12)]
    assert names[0] == postprocess.transition_name(postprocess.CINEMATIC, "proj-b", 0)
    assert all(a in postprocess.CINEMATIC.transitions for a in names)
    assert all(a != b for a, b in pairwise(names))


def test_finish_grade_skips_heavy_effects_for_preview():
    assert (
        postprocess.finish_grade(postprocess.SUBTLE, preview=True) == postprocess.OFF.grade_filter
    )
    assert (
        postprocess.finish_grade(postprocess.CINEMATIC, preview=True)
        == postprocess.OFF.grade_filter
    )
    assert (
        postprocess.finish_grade(postprocess.SUBTLE, preview=False)
        == postprocess.SUBTLE.grade_filter
    )
    assert (
        postprocess.finish_grade(postprocess.CINEMATIC, preview=False)
        == postprocess.CINEMATIC.grade_filter
    )


def test_post_process_setting_exposes_option_help():
    from reelcraft.services import settings as settings_service
    from reelcraft.storage.db import session_scope

    with session_scope() as s:
        items = {it.key: it for it in settings_service.list_all(s)}
    post = items["post_process"]
    assert tuple(post.option_help.keys()) == ("off", "subtle", "cinematic")
    assert all(text.strip() for text in post.option_help.values())
