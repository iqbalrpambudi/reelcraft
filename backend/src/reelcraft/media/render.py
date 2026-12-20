import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

from reelcraft.core.errors import ReelcraftError
from reelcraft.media import fonts, postprocess
from reelcraft.media.framing import Frame
from reelcraft.media.subtitles import HEIGHT, WIDTH
from reelcraft.media.tools import require

FPS = 30
MUSIC_VOLUME = 0.35  # under the voice even before ducking
FADE = 1.5  # seconds the music fades out at the end
LUFS = -14  # what YouTube, Reels and TikTok normalise to
LUFS_TOLERANCE = 0.2  # LU the final mix may sit off LUFS; the gate allows 1
MEASURES = 4  # times the gain is corrected on the limited sound
PEAK = 0.84  # -1.5 dBTP, headroom for the AAC encoder
SUBSCRIBE_AT, SUBSCRIBE_FOR = 9, 3.5  # seconds before the end it shows, and for how long
# Mild grade before subtitles, so text stays untouched: contrast, a little colour, light sharpen
GRADE = postprocess.OFF.grade_filter
JOIN_BATCH = 10  # max clips per xfade pass to keep decoder memory bounded
PREVIEW = 2  # a preview is this many times smaller each way, and encoded for speed
WATERMARK_HOP = 5  # seconds the watermark stays in one spot
# Top-left, top-right, centre: a moving mark can't be cropped or blurred out in one go
_SPOT = f"mod(floor(t/{WATERMARK_HOP})\\,3)"
WATERMARK_X = f"if(eq({_SPOT}\\,0)\\,w/27\\,if(eq({_SPOT}\\,1)\\,w-tw-w/27\\,(w-tw)/2))"
WATERMARK_Y = f"if(lt({_SPOT}\\,2)\\,h/24\\,h*0.45)"
# Where a watermark can sit: ffmpeg x and y expressions. The bottom quarter is left out, as
# Shorts and Reels cover it with their own buttons.
SPOTS = {
    "hop": (WATERMARK_X, WATERMARK_Y),
    "top-left": ("w/27", "h/24"),
    "top-center": ("(w-tw)/2", "h/24"),
    "top-right": ("w-tw-w/27", "h/24"),
    "center": ("(w-tw)/2", "h*0.45"),
}


@dataclass(frozen=True)
class Mark:
    """How the watermark looks; size and outline in pixels of the 1080x1920 frame."""

    font: str = "Arial"
    size: int = 40
    outline: int = 2
    opacity: int = 85  # percent
    position: str = "hop"  # a key of SPOTS


def _size(preview: bool) -> tuple[int, int]:
    return (WIDTH // PREVIEW, HEIGHT // PREVIEW) if preview else (WIDTH, HEIGHT)


def _encode(preview: bool, preset: str, crf: int) -> tuple[str, ...]:
    preset, crf = ("ultrafast", 28) if preview else (preset, crf)
    return ("-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-pix_fmt", "yuv420p")


def check_background(background: str) -> None:
    if background not in ("smart", "blur", "cover") and not re.fullmatch(
        r"#[0-9a-fA-F]{6}", background
    ):
        raise ReelcraftError(
            f"Background '{background}' tidak dikenal. Pilihan: smart, blur, cover, #RRGGBB"
        )


def clip(
    src: Path,
    dest: Path,
    start: float,
    length: float,
    slot: float,
    background: str,
    preview: bool = False,
    frame: Frame | None = None,
    motion: str | None = None,
    extra_tail: float = 0.0,
    max_source_end: float | None = None,
    zoom: float = 1.0,
) -> None:
    """`length` s of `src` from `start`, sped up or slowed to fill `slot` s, as a 9:16 frame:
    blur (the clip over a blurred copy of itself), smart (blur, the clip first cropped to `frame`),
    cover (cropped to fill), or a #RRGGBB colour."""
    w, h = _size(preview)
    cover = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}"
    contain = f"scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2"
    out_duration = slot + extra_tail
    trim_duration = length + extra_tail * (length / max(slot, 0.001))
    if max_source_end is not None:
        # Never read past the scene cut for an xfade tail; tpad holds the last clean frame instead
        trim_duration = min(trim_duration, max(0.0, max_source_end - start))
    fit = f"trim=duration={trim_duration:.4f},setpts={slot / length:.5f}*(PTS-STARTPTS)"
    # A source ending early would leave the slot short and the voice drifting: hold the last frame
    tail = f"setsar=1,fps={FPS},tpad=stop_mode=clone:stop_duration={out_duration:.3f}"
    if zoom > 1.001:
        zw = (int(w * zoom) // 2) * 2
        zh = (int(h * zoom) // 2) * 2
        tail = f"scale={zw}:{zh}:flags=lanczos,crop={w}:{h},{tail}"
    if motion:
        tail = f"{tail},{motion}"
    if background in ("blur", "smart"):
        crop = ""
        if background == "smart" and frame and frame.width < 1:
            x = f"{frame.start:.4f}+{frame.end - frame.start:.4f}*min(t/{slot:.3f}\\,1)"
            crop = f"crop=trunc(iw*{frame.width:.4f}/2)*2:ih:'iw*({x})':0,"
        graph = (
            f"[0:v]{fit},split[a][b];"
            f"[a]{cover},boxblur={28 // (PREVIEW if preview else 1)}:6,"
            "eq=brightness=-0.08:saturation=0.85[bg];"
            f"[b]{crop}{contain}[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,{tail}[v]"
        )
    elif background == "cover":
        graph = f"[0:v]{fit},{cover},{tail}[v]"
    else:
        pad = f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color={background}"
        graph = f"[0:v]{fit},{contain},{pad},{tail}[v]"
    _ffmpeg(
        *("-ss", f"{start:.4f}", "-t", f"{trim_duration + 0.3:.4f}", "-i", str(src)),
        *("-filter_complex", graph, "-map", "[v]", "-t", f"{out_duration:.4f}", "-an"),
        *_encode(preview, "ultrafast", 18),  # re-encoded once more at the end
        str(dest),
    )


def concat(chunks: list[Path], dest: Path) -> None:
    listing = dest.with_suffix(".txt")
    listing.write_text("".join(f"file '{c.resolve()}'\n" for c in chunks))
    _ffmpeg("-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(dest))


def _xfade_group(
    chunks: list[Path],
    slots: list[float],
    dest: Path,
    preset: postprocess.Preset,
    seed: str,
    cut_offset: int,
) -> None:
    inputs = [arg for c in chunks for arg in ("-i", str(c))]
    parts = [f"[{i}:v]settb=AVTB,fps={FPS},format=yuv420p[v{i}]" for i in range(len(chunks))]
    prev_label = "v0"
    offset = 0.0
    for i in range(len(chunks) - 1):
        offset += slots[i]
        out_label = "v" if i == len(chunks) - 2 else f"x{i}"
        name = postprocess.transition_name(preset, seed, cut_offset + i) or "fade"
        parts.append(
            f"[{prev_label}][v{i + 1}]xfade=transition={name}"
            f":duration={preset.transition_duration:.4f}:offset={offset:.4f}[{out_label}]"
        )
        prev_label = out_label
    _ffmpeg(
        *inputs,
        *("-filter_complex", ";".join(parts), "-map", "[v]", "-an"),
        *_encode(False, "ultrafast", 18),
        str(dest),
    )


def join(
    chunks: list[Path],
    slots: list[float],
    dest: Path,
    preset: postprocess.Preset,
    seed: str,
    preview: bool = False,
) -> None:
    """Join clip chunks with xfade transitions when eligible, falling back to stream copy."""
    if (
        preview
        or preset.transition_duration <= 0
        or len(chunks) < 2
        or any(s <= preset.transition_duration * 2 for s in slots)
    ):
        concat(chunks, dest)
        return
    if len(chunks) <= JOIN_BATCH:
        _xfade_group(chunks, slots, dest, preset, seed, 0)
        return
    batch_files: list[Path] = []
    batch_slots: list[float] = []
    for b, start in enumerate(range(0, len(chunks), JOIN_BATCH)):
        b_chunks = chunks[start : start + JOIN_BATCH]
        b_slots = slots[start : start + JOIN_BATCH]
        if len(b_chunks) == 1:
            batch_files.append(b_chunks[0])
        else:
            batch_out = dest.with_name(f"{dest.stem}.batch{b}.mp4")
            _xfade_group(b_chunks, b_slots, batch_out, preset, seed, start)
            batch_files.append(batch_out)
        batch_slots.append(sum(b_slots))
    _xfade_group(batch_files, batch_slots, dest, preset, f"{seed}:batch", 0)


def finish(
    work: Path,
    voice: Path,
    music: Path | None,
    watermark: str | None,
    duration: float,
    dest: Path,
    preview: bool = False,
    subscribe: str | None = None,
    mark: Mark = Mark(),
    post: postprocess.Preset = postprocess.OFF,
) -> None:
    """work/video.mp4 + voice (+ music ducked under it) + work/subs.ass (+ watermark) -> dest,
    its sound at -14 LUFS.

    Runs inside `work` so the filter graph names its files relatively: no path escaping."""
    video = f"[0:v]{postprocess.finish_grade(post, preview)}," + _ass(work)
    if watermark:
        video += _watermark(work, watermark, mark)
    if subscribe:
        video += _subscribe(work, subscribe, max(duration - SUBSCRIBE_AT, 0))
    inputs = ["-i", "video.mp4", "-i", str(voice.resolve())]
    audio = "[1:a]anull[mix]"
    if music:
        inputs += ["-stream_loop", "-1", "-i", str(music.resolve())]  # loops if shorter
        fade = max(duration - FADE, 0)
        audio = (
            "[1:a]asplit[vo][key];"
            f"[2:a]volume={MUSIC_VOLUME},afade=t=out:st={fade:.3f}:d={FADE}[bed];"
            # The bed drops while the voice speaks and comes back in the pauses
            "[bed][key]sidechaincompress=threshold=0.035:ratio=5:attack=15:release=260[duck];"
            "[vo][duck]amix=inputs=2:duration=first:normalize=0[mix]"
        )

    # Measured first, then one fixed gain: single-pass loudnorm pumps, and turns silence into NaN.
    # The limiter squashes the peaks the gain pushes over PEAK, which costs loudness, so the gain
    # is corrected on what comes out of it until that sits on target.
    def measure(gain: float) -> float:
        graph = f"{audio};[mix]{_gain(gain)},ebur128=framelog=quiet[m]"
        return _loudness([*inputs, "-filter_complex", graph, "-t", f"{duration:.3f}"], work)

    loudness = measure(0.0)
    gain = 0.0
    if loudness > -70:  # -70 is ebur128's floor: silence
        gain = LUFS - loudness
        for _ in range(MEASURES):
            off = LUFS - measure(gain)
            if abs(off) < LUFS_TOLERANCE:
                break
            gain += off
    audio += f";[mix]{_gain(gain)}[a]"
    _ffmpeg(
        *inputs,
        *("-filter_complex", f"{video}[v];{audio}", "-map", "[v]", "-map", "[a]"),
        *("-t", f"{duration:.3f}"),
        *_encode(preview, "slow", 23),
        # CRF 23 with a bitrate cap keeps files small for sosmed
        *(() if preview else ("-maxrate", "8M", "-bufsize", "16M", "-profile:v", "high")),
        *("-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-map_metadata", "-1"),
        str(dest.resolve()),
        cwd=work,
    )


def _gain(db: float) -> str:
    return f"volume={db:.2f}dB,alimiter=limit={PEAK}:level=false"


def _ass(work: Path) -> str:
    fonts.install(work)
    return "ass=subs.ass:fontsdir=fonts"


def _watermark(work: Path, text: str, mark: Mark) -> str:
    (work / "watermark.txt").write_text(text)
    alpha = mark.opacity / 100
    file = fonts.regular(mark.font)
    face = f"fontfile={file}" if file else f"font='{mark.font}'"
    return (
        f",drawtext=textfile=watermark.txt:expansion=none:{face}"
        f":fontcolor=white@{alpha:.2f}:bordercolor=black@{alpha * 0.6:.2f}"
        f":fontsize=h*{mark.size}/{HEIGHT}:borderw={mark.outline}"
        f":x={SPOTS[mark.position][0]}:y={SPOTS[mark.position][1]}"
    )


# Words of the sample line `still` draws, one a second; the middle one is spoken at the frame
SAMPLE = [
    {
        "words": [
            {"text": t, "start": i, "end": i + 1} for i, t in enumerate(("Ini", "contoh", "teks"))
        ]
    }
]


def still(work: Path, dest: Path, watermark: str | None, mark: Mark) -> None:
    """One 1080x1920 PNG of work/subs.ass (made from SAMPLE) and the watermark over a flat
    background, drawn by the same filters as a real render."""
    video = _ass(work) + (_watermark(work, watermark, mark) if watermark else "")
    _ffmpeg(
        *("-f", "lavfi", "-i", f"color=c=0x5a6b7b:s={WIDTH}x{HEIGHT}:d=3:r=10"),
        *("-vf", video, "-ss", "1.5", "-frames:v", "1", str(dest.resolve())),
        cwd=work,
    )


def _subscribe(work: Path, name: str, start: float) -> str:
    """A white card with the channel name and a red SUBSCRIBE button, mid-screen above the
    subtitles, for SUBSCRIBE_FOR seconds from `start`."""
    # shortcut: fixed-size card, so long names are cut; measure the text if names often run long
    (work / "subscribe.txt").write_text(name if len(name) <= 14 else name[:13] + "…")
    on = f"enable='between(t,{start:.2f},{start + SUBSCRIBE_FOR:.2f})'"
    return (
        f",drawbox=x=iw*0.22:y=ih*0.58:w=iw*0.56:h=ih*0.058:color=white@0.95:t=fill:{on}"
        f",drawbox=x=iw*0.545:y=ih*0.5915:w=iw*0.215:h=ih*0.035:color=0xE62117:t=fill:{on}"
        ",drawtext=textfile=subscribe.txt:expansion=none:fontcolor=black:fontsize=h/52"
        f":x=w*0.25:y=h*0.609-th/2:{on}"
        ",drawtext=text=SUBSCRIBE:fontcolor=white:fontsize=h/64"
        f":x=w*0.6525-tw/2:y=h*0.609-th/2:{on}"
    )


def _loudness(args: list[str], cwd: Path) -> float:
    """Integrated loudness (LUFS) of the [m] stream `args` builds."""
    out = subprocess.run(
        [require("ffmpeg"), "-nostats", *args, "-map", "[m]", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=False,
        cwd=cwd,
    )
    found = re.findall(r"I:\s+(-?[\d.]+|-inf) LUFS", out.stderr)
    if out.returncode != 0 or not found:
        raise ReelcraftError(f"ffmpeg gagal mengukur loudness: {out.stderr.strip()[-500:]}")
    return float(found[-1])


def _ffmpeg(*args: str, cwd: Path | None = None) -> None:
    out = subprocess.run(
        [require("ffmpeg"), "-y", "-v", "error", *args],
        capture_output=True,
        text=True,
        check=False,
        cwd=cwd,
    )
    if out.returncode != 0:
        raise ReelcraftError(f"ffmpeg gagal: {out.stderr.strip()[-500:]}")
