import re
from pathlib import Path

from pysubs2 import Alignment, Color, SSAEvent, SSAFile, SSAStyle

from reelcraft.core.errors import ReelcraftError

WIDTH, HEIGHT = 1080, 1920
FONT_SIZE = 64
# Where the bottom of the text sits, in percent from the top of the frame: above the caption
# and buttons the Shorts / Reels UI draws over the bottom quarter
POSITION = 75


def _rgb(hex_color: str) -> tuple[int, int, int]:
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", hex_color):
        raise ReelcraftError(f"Warna subtitle '{hex_color}' harus berformat #RRGGBB")
    return int(hex_color[1:3], 16), int(hex_color[3:5], 16), int(hex_color[5:7], 16)


def karaoke(
    segments: list[dict],
    font: str,
    highlight: str,
    dest: Path,
    group_size: int = 1,
    *,
    size: int = FONT_SIZE,
    position: int = POSITION,
    outline: int = 3,
    opacity: int = 100,
    text_color: str = "#FFFFFF",
) -> None:
    """Words `group_size` at a time, uppercase; in a group of several, the spoken one is coloured.
    One word stays white, like popular Shorts."""
    if not 1 <= group_size <= 3:
        raise ReelcraftError(f"Jumlah kata subtitle harus 1 sampai 3, bukan {group_size}")
    r, g, b = _rgb(highlight)
    alpha = round(255 * (100 - opacity) / 100)  # ASS alpha: 0 opaque, 255 invisible
    color = f"&H{b:02X}{g:02X}{r:02X}&"
    subs = SSAFile()
    subs.info.update({"PlayResX": str(WIDTH), "PlayResY": str(HEIGHT)})
    subs.styles["Default"] = SSAStyle(
        fontname=font,
        fontsize=size,
        bold=True,
        primarycolor=Color(*_rgb(text_color), alpha),
        outlinecolor=Color(0, 0, 0, alpha),
        outline=outline,
        shadow=0,
        alignment=Alignment.BOTTOM_CENTER,
        marginv=round(HEIGHT * (100 - position) / 100),
    )
    for seg in segments:
        # Braces would open an override block; drop them from spoken text
        words = [(re.sub(r"[{}\\]", "", w["text"]).upper(), w) for w in seg["words"]]
        words = [(text, w) for text, w in words if text.strip()]
        for i in range(0, len(words), group_size):
            group = words[i : i + group_size]
            for j, (_, w) in enumerate(group):
                end = group[j + 1][1]["start"] if j < len(group) - 1 else w["end"]
                text = " ".join(
                    f"{{\\c{color}}}{t}{{\\r}}" if k == j and group_size > 1 else t
                    for k, (t, _) in enumerate(group)
                )
                start_ms = round(w["start"] * 1000)
                subs.append(
                    SSAEvent(start=start_ms, end=max(round(end * 1000), start_ms + 100), text=text)
                )
    subs.save(str(dest))
