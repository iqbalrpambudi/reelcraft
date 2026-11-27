"""Reusable 2D Flat fullscreen (1080x1920) SVG components for Anicraft explainer videos."""

import random
from collections.abc import Callable
from pathlib import Path

W, H = 1080, 1920
FONT = 'font-family="Avenir Next"'


def save_svg(out_dir: Path, name: str, body: str, w: int = W, h: int = H, defs: str = "") -> Path:
    """Write a clean standalone SVG file without clipPaths or filters."""
    out_dir.mkdir(parents=True, exist_ok=True)
    attrs = f'xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"'
    head = f"<svg {attrs}>"
    mid = f"<defs>{defs}</defs>" if defs else ""
    dest = out_dir / f"{name}.svg"
    dest.write_text(f"{head}{mid}{body}</svg>", encoding="utf-8")
    return dest


def rect(
    x: float,
    y: float,
    w: float,
    h: float,
    fill: str,
    rx: float = 0,
    op: float | None = None,
    stroke: str | None = None,
    sw: float | None = None,
) -> str:
    o = f' opacity="{op}"' if op is not None else ""
    r = f' rx="{rx}"' if rx else ""
    st = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    geom = f'x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}"'
    return f'<rect {geom}{r} fill="{fill}"{st}{o}/>'


def circle(
    cx: float,
    cy: float,
    r: float,
    fill: str,
    op: float | None = None,
    stroke: str | None = None,
    sw: float | None = None,
) -> str:
    o = f' opacity="{op}"' if op is not None else ""
    st = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{fill}"{st}{o}/>'


def path(
    d: str,
    fill: str = "none",
    stroke: str | None = None,
    sw: float | None = None,
    op: float | None = None,
) -> str:
    s = (
        f' stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"'
        if stroke
        else ""
    )
    o = f' opacity="{op}"' if op is not None else ""
    return f'<path d="{d}" fill="{fill}"{s}{o}/>'


def poly(pts: list[tuple[float, float]], fill: str, op: float | None = None) -> str:
    d = "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"
    return path(d, fill=fill, op=op)


def text(
    x: float,
    y: float,
    content: str,
    size: int,
    fill: str = "#FFFFFF",
    weight: str = "bold",
    anchor: str = "middle",
    op: float | None = None,
) -> str:
    o = f' opacity="{op}"' if op is not None else ""
    esc = content.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return (
        f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}" {FONT} '
        f'font-weight="{weight}" font-size="{size}" fill="{fill}"{o}>{esc}</text>'
    )


def grad(gid: str, stops: list[tuple[float, str]], x2: int = 0, y2: int = 1) -> str:
    inner = "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops)
    return f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}">{inner}</linearGradient>'


def mix(a: str, b: str, t: float) -> str:
    ca = [int(a[i : i + 2], 16) for i in (1, 3, 5)]
    cb = [int(b[i : i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(ca, cb, strict=True))


# ------------------------------------------------------------------------------
# Atmospheric & World Elements
# ------------------------------------------------------------------------------
def sun_orb(cx: float, cy: float, core: str = "#FFF7D6", halo: str = "#FDE68A") -> str:
    return (
        circle(cx, cy, 260, halo, 0.10)
        + circle(cx, cy, 185, halo, 0.16)
        + circle(cx, cy, 125, halo, 0.28)
        + circle(cx, cy, 80, core)
    )


def make_cloud(
    x: float, y: float, s: float, c1: str = "#FFFFFF", c2: str = "#E2E8F0", op: float = 0.92
) -> str:
    return (
        rect(x, y - 24 * s, 250 * s, 48 * s, c1, rx=24 * s, op=op)
        + circle(x + 76 * s, y - 32 * s, 44 * s, c1, op)
        + circle(x + 144 * s, y - 44 * s, 56 * s, c1, op)
        + circle(x + 196 * s, y - 24 * s, 34 * s, c1, op)
        + rect(x + 16 * s, y + 6 * s, 218 * s, 16 * s, c2, rx=8 * s, op=op)
    )


def cloud_strip(
    c1: str = "#FFFFFF", c2: str = "#E2E8F0", op: float = 0.9, y_base: float = 720
) -> tuple[str, int]:
    """Wide horizontal cloud band positioned cleanly below header/HUD pills."""
    body = (
        make_cloud(60, y_base + 40, 0.90, c1, c2, op)
        + make_cloud(540, y_base - 30, 0.72, c1, c2, op)
        + make_cloud(940, y_base + 90, 0.84, c1, c2, op)
        + make_cloud(1360, y_base, 0.78, c1, c2, op)
    )
    return body, 1680


def birds_flock(col: str = "#334155", y_base: float = 760) -> str:
    out = ""
    specs = [
        (180, y_base, 1.0),
        (138, y_base + 24, 0.85),
        (218, y_base + 26, 0.9),
        (100, y_base + 50, 0.72),
        (255, y_base + 52, 0.78),
        (72, y_base + 72, 0.65),
    ]
    for bx, by, s in specs:
        w2 = 16 * s
        out += path(
            f"M {bx - w2:.1f} {by:.1f} Q {bx - w2 / 2:.1f} {by - 9 * s:.1f} {bx:.1f} {by:.1f} "
            f"Q {bx + w2 / 2:.1f} {by - 9 * s:.1f} {bx + w2:.1f} {by:.1f}",
            stroke=col,
            sw=3.4 * s,
        )
    return out


def stars_layer(seed: int = 99, count: int = 36, y_max: int = 640) -> str:
    rng = random.Random(seed)
    return "".join(
        circle(
            rng.randint(40, W - 40),
            rng.randint(40, y_max),
            rng.uniform(2.2, 4.8),
            "#FEF9C3",
            rng.uniform(0.55, 1.0),
        )
        for _ in range(count)
    )


def skyline_layer(
    y_ground: float,
    seed: int,
    cols: list[str],
    min_h: int,
    max_h: int,
    win_col: str | None = None,
    win_prob: float = 0.3,
) -> str:
    rng = random.Random(seed)
    out = ""
    x = -20
    while x < W + 20:
        bw = rng.randint(85, 165)
        bh = rng.randint(min_h, max_h)
        top = y_ground - bh
        c = rng.choice(cols)
        out += rect(x, top, bw, bh + 20, c, rx=4)
        out += rect(x, top, bw, 8, mix(c, "#FFFFFF", 0.14))
        out += rect(x + bw - 12, top + 8, 12, bh + 12, mix(c, "#000000", 0.14))
        if rng.random() < 0.4:
            out += rect(x + bw * 0.65, top - 45, 4, 45, mix(c, "#000000", 0.15))
        if win_col:
            for wy in range(int(top) + 24, int(y_ground) - 30, 32):
                for wx in range(int(x) + 16, int(x + bw) - 24, 24):
                    if rng.random() < win_prob:
                        out += rect(wx, wy, 12, 18, win_col, rx=2, op=0.85)
                    else:
                        out += rect(wx, wy, 12, 18, mix(c, "#0F172A", 0.35), rx=2, op=0.55)
        x += bw + rng.randint(-8, 8)
    return out


def draw_car(x: float, bottom: float, facing_left: bool, color: str, scale: float = 1.0) -> str:
    length = 170 * scale

    def fx(d: float) -> float:
        return x + d * scale if facing_left else x + length - d * scale

    s = rect(x, bottom - 42 * scale, length, 30 * scale, color, rx=11 * scale)
    s += poly(
        [
            (fx(34), bottom - 40 * scale),
            (fx(58), bottom - 68 * scale),
            (fx(122), bottom - 68 * scale),
            (fx(142), bottom - 40 * scale),
        ],
        color,
    )
    s += poly(
        [
            (fx(45), bottom - 42 * scale),
            (fx(63), bottom - 61 * scale),
            (fx(88), bottom - 61 * scale),
            (fx(88), bottom - 42 * scale),
        ],
        "#BAE6FD",
    )
    s += poly(
        [
            (fx(94), bottom - 42 * scale),
            (fx(94), bottom - 61 * scale),
            (fx(118), bottom - 61 * scale),
            (fx(132), bottom - 42 * scale),
        ],
        "#BAE6FD",
    )
    s += rect(min(fx(4), fx(15)), bottom - 34 * scale, 11 * scale, 6 * scale, "#FEF08A", rx=2)
    s += rect(
        min(fx(170 - 4), fx(170 - 12)), bottom - 34 * scale, 8 * scale, 6 * scale, "#F87171", rx=2
    )
    for wd in (38, 132):
        s += circle(fx(wd), bottom - 11 * scale, 13 * scale, "#1E293B")
        s += circle(fx(wd), bottom - 11 * scale, 5 * scale, "#94A3B8")
    return s


def car_strip(
    bottom: float, facing_left: bool, seed: int, scale: float = 1.0, strip_w: int = 3600
) -> tuple[str, int]:
    rng = random.Random(seed)
    cols = ["#EF4444", "#F59E0B", "#3B82F6", "#10B981", "#F8FAFC", "#8B5CF6", "#EC4899"]
    out, x = "", 80
    while x < strip_w - 220:
        out += draw_car(x, bottom, facing_left, rng.choice(cols), scale)
        x += rng.randint(320, 620)
    return out, strip_w


# ------------------------------------------------------------------------------
# Floating HUD, Subtitles & Pure Vector Icons
# ------------------------------------------------------------------------------
IconFn = Callable[[float, float, str], str]


def ico_track(cx: float, cy: float, col: str) -> str:
    s = path(
        f"M {cx - 15} {cy + 14} L {cx - 7} {cy - 14} M {cx + 15} {cy + 14} L {cx + 7} {cy - 14}",
        stroke=col,
        sw=3.8,
    )
    for dy, hw in [(-8, 9), (0, 12), (8, 15)]:
        s += path(f"M {cx - hw} {cy + dy} H {cx + hw}", stroke=col, sw=3)
    return s


def ico_bolt(cx: float, cy: float, col: str) -> str:
    return poly(
        [
            (cx + 3, cy - 17),
            (cx - 12, cy + 3),
            (cx, cy + 3),
            (cx - 4, cy + 17),
            (cx + 12, cy - 3),
            (cx, cy - 3),
        ],
        col,
    )


def ico_people(cx: float, cy: float, col: str) -> str:
    s = circle(cx, cy - 8, 6.5, col)
    s += path(
        f"M {cx - 11} {cy + 14} Q {cx - 11} {cy + 2} {cx} {cy + 2} "
        f"Q {cx + 11} {cy + 2} {cx + 11} {cy + 14} Z",
        fill=col,
    )
    s += circle(cx - 14, cy - 4, 4.5, col, 0.75) + circle(cx + 14, cy - 4, 4.5, col, 0.75)
    s += path(
        f"M {cx - 21} {cy + 14} Q {cx - 21} {cy + 5} {cx - 14} {cy + 5} "
        f"Q {cx - 9} {cy + 5} {cx - 9} {cy + 14} Z",
        fill=col,
        op=0.75,
    )
    s += path(
        f"M {cx + 9} {cy + 14} Q {cx + 9} {cy + 5} {cx + 14} {cy + 5} "
        f"Q {cx + 21} {cy + 5} {cx + 21} {cy + 14} Z",
        fill=col,
        op=0.75,
    )
    return s


def ico_check(cx: float, cy: float, col: str) -> str:
    d = f"M {cx - 13} {cy + 1} L {cx - 4} {cy + 10} L {cx + 14} {cy - 10}"
    return path(d, stroke=col, sw=5)


def ico_arrow_down(cx: float, cy: float, col: str) -> str:
    return path(
        f"M {cx} {cy - 11} V {cy + 10} M {cx - 8} {cy + 2} L {cx} {cy + 11} L {cx + 8} {cy + 2}",
        stroke=col,
        sw=4,
    )


def ico_clock(cx: float, cy: float, col: str) -> str:
    return circle(cx, cy, 15, "none", stroke=col, sw=3.5) + path(
        f"M {cx} {cy - 9} V {cy} L {cx + 7} {cy + 4}", stroke=col, sw=3.5
    )


def floating_header(badge: str, title: str, col: str, step: int = 0, total: int = 0) -> str:
    s = ""
    if total > 1:
        span = (total - 1) * 85
        start_x = 540 - span / 2
        for idx in range(1, total + 1):
            px = start_x + (idx - 1) * 85
            active = idx == step
            s += rect(
                px - (26 if active else 11),
                108,
                52 if active else 22,
                12,
                col if active else "#FFFFFF",
                rx=6,
                op=1.0 if active else 0.45,
            )
    s += rect(340, 148, 400, 68, col, rx=34)
    s += text(540, 195, badge, 36, "#FFFFFF", "bold")
    s += text(542, 294, title, 66, "#0F172A", "bold", op=0.30)
    s += text(540, 290, title, 66, "#FFFFFF", "bold")
    return s


def hud_pill(y: float, tag: str, val: str, accent: str, icon_fn: IconFn) -> str:
    s = rect(70, y, 940, 88, "#0F172A", rx=24, op=0.78)
    s += rect(88, y + 14, 60, 60, accent, rx=16)
    s += icon_fn(118, y + 44, "#FFFFFF")
    s += text(172, y + 36, tag.upper(), 21, "#FDE68A", "bold", anchor="start")
    s += text(172, y + 70, val, 30, "#FFFFFF", "bold", anchor="start")
    return s


def callout_box(
    x: float,
    y: float,
    w: float,
    title: str,
    sub: str,
    px: float,
    py: float,
    accent: str,
    icon_fn: IconFn,
    bg: str = "#0F172A",
) -> str:
    """Floating callout card with a vector icon and pointer line to (px, py)."""
    h = 94
    anchor_y = y + h if py > y + h else y
    s = rect(x, y, w, h, bg, rx=24, op=0.90)
    s += circle(x + 41, y + 47, 20, accent) + icon_fn(x + 41, y + 47, bg)
    s += text(x + 75, y + 38, title, 27, "#FFFFFF", anchor="start")
    s += text(x + 75, y + 72, sub, 22, "#FDE68A", anchor="start")
    s += path(f"M {x + w * 0.42:.1f} {anchor_y:.1f} L {px:.1f} {py:.1f}", stroke=accent, sw=5)
    s += circle(px, py, 10, accent)
    return s


def subtitle_pill(lines: list[str], accent: str = "#FBBF24") -> str:
    """Safe-zone floating bottom subtitle (y=1600..1756, above Reels/TikTok/Shorts UI)."""
    l1 = lines[0] if lines else ""
    l2 = lines[1] if len(lines) > 1 else ""
    s = rect(64, 1600, 952, 156, "#0B1220", rx=28, op=0.88)
    s += rect(86, 1624, 9, 108, accent, rx=4.5)
    if l2:
        s += text(552, 1666, l1, 40, "#FFFFFF", "bold")
        s += text(552, 1720, l2, 40, "#FDE68A", "bold")
    else:
        s += text(552, 1692, l1, 42, "#FFFFFF", "bold")
    return s
