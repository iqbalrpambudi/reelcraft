"""Explainer themes: each one is 2D or 3D and is drawn by exactly one engine, so picking a theme
picks the engine (ADR 0019)."""

from dataclasses import dataclass
from typing import Literal

Dimension = Literal["2d", "3d"]
Engine = Literal["remotion", "anicraft"]


@dataclass(frozen=True)
class Theme:
    label: str
    dimension: Dimension
    engine: Engine
    prompt: str  # what the storyboard agent is told; the engine's skill has a section per theme


THEMES: dict[str, Theme] = {
    "geo-map": Theme(
        "Geo map",
        "2d",
        "remotion",
        "preset geo-map, element world-map (flat satellite map with flags; "
        "SKILL.md 'Geo-map style')",
    ),
    "dark-mystery": Theme(
        "Dark explainer",
        "2d",
        "remotion",
        "preset dark-mystery (dark 2D riddle; SKILL.md 'Dark-mystery style')",
    ),
    "paper-cut": Theme(
        "Paper cut",
        "2d",
        "remotion",
        "a papercut preset (kraft-warm, pastel-kids, bold-editorial or vox-detective); most "
        "scenes a layered paper-set diorama (SKILL.md 'Paper-cut style')",
    ),
    "2d-flat": Theme(
        "2D flat",
        "2d",
        "anicraft",
        "2D Flat fullscreen 9:16 editorial vector world with layered micro-animations "
        "(SKILL.md 'Style: 2d-flat')",
    ),
    "globe": Theme(
        "Globe map",
        "3d",
        "remotion",
        "preset geo-map, element globe-map (3D globe; SKILL.md 'Globe-map style')",
    ),
    "mini-city": Theme(
        "Mini city",
        "3d",
        "remotion",
        "preset mini-city (3D city from OpenStreetMap; SKILL.md 'Mini-city style')",
    ),
}
DEFAULT_THEME = "geo-map"


def theme_of(key: str | None) -> Theme:
    """The project's theme; a key from before themes existed (e.g. 'auto') gets the default."""
    return THEMES.get(key or "", THEMES[DEFAULT_THEME])
