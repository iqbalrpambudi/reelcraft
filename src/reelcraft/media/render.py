import re
import subprocess
from pathlib import Path

from reelcraft.core.errors import ReelcraftError
from reelcraft.media.framing import Frame
from reelcraft.media.subtitles import HEIGHT, WIDTH
from reelcraft.media.tools import require

FPS = 30
MUSIC_VOLUME = 0.35  # under the voice even before ducking
FADE = 1.5  # seconds the music fades out at the end
LUFS = -14  # what YouTube, Reels and TikTok normalise to
PEAK = 0.84  # -1.5 dBTP, headroom for the AAC encoder
SUBSCRIBE_AT, SUBSCRIBE_FOR = 9, 3.5  # seconds before the end it shows, and for how long
PREVIEW = 2  # a preview is this many times smaller each way, and encoded for speed
WATERMARK_HOP = 5  # seconds the watermark stays in one spot
# Top-left, top-right, centre: a moving mark can't be cropped or blurred out in one go
_SPOT = f"mod(floor(t/{WATERMARK_HOP})\\,3)"
WATERMARK_X = f"if(eq({_SPOT}\\,0)\\,w/27\\,if(eq({_SPOT}\\,1)\\,w-tw-w/27\\,(w-tw)/2))"
WATERMARK_Y = f"if(lt({_SPOT}\\,2)\\,h/24\\,h*0.45)"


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
) -> None:
    """`length` s of `src` from `start`, sped up or slowed to fill `slot` s, as a 9:16 frame:
    blur (the clip over a blurred copy of itself), smart (blur, the clip first cropped to `frame`),
    cover (cropped to fill), or a #RRGGBB colour."""
    w, h = _size(preview)
    cover = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}"
    contain = f"scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2"
    fit = f"trim=duration={length:.4f},setpts={slot / length:.5f}*(PTS-STARTPTS)"
    # A source ending early would leave the slot short and the voice drifting: hold the last frame
    tail = f"setsar=1,fps={FPS},tpad=stop_mode=clone:stop_duration={slot:.3f}"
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
        *("-ss", f"{start:.4f}", "-t", f"{length + 0.3:.4f}", "-i", str(src)),
        *("-filter_complex", graph, "-map", "[v]", "-t", f"{slot:.4f}", "-an"),
        *_encode(preview, "ultrafast", 18),  # re-encoded once more at the end
        str(dest),
    )


def concat(chunks: list[Path], dest: Path) -> None:
    listing = dest.with_suffix(".txt")
    listing.write_text("".join(f"file '{c.resolve()}'\n" for c in chunks))
    _ffmpeg("-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(dest))


def finish(
    work: Path,
    voice: Path,
    music: Path | None,
    watermark: str | None,
    duration: float,
    dest: Path,
    preview: bool = False,
    subscribe: str | None = None,
) -> None:
    """work/video.mp4 + voice (+ music ducked under it) + work/subs.ass (+ watermark) -> dest,
    its sound at -14 LUFS.

    Runs inside `work` so the filter graph names its files relatively: no path escaping."""
    video = "[0:v]ass=subs.ass"
    if watermark:
        (work / "watermark.txt").write_text(watermark)
        video += (
            ",drawtext=textfile=watermark.txt:expansion=none:fontcolor=white@0.85"
            ":bordercolor=black@0.5:fontsize=h/48:borderw=2"
            f":x={WATERMARK_X}:y={WATERMARK_Y}"
        )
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
    # Measured first, then one fixed gain: single-pass loudnorm pumps, and turns silence into NaN
    measure = f"{audio};[mix]ebur128=framelog=quiet[m]"
    loudness = _loudness([*inputs, "-filter_complex", measure, "-t", f"{duration:.3f}"], work)
    gain = LUFS - loudness if loudness > -70 else 0  # -70 is ebur128's floor: silence
    audio += f";[mix]volume={gain:.2f}dB,alimiter=limit={PEAK}:level=false[a]"
    _ffmpeg(
        *inputs,
        *("-filter_complex", f"{video}[v];{audio}", "-map", "[v]", "-map", "[a]"),
        *("-t", f"{duration:.3f}"),
        *_encode(preview, "veryfast", 20),
        *("-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(dest.resolve())),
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
