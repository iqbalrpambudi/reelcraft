"""Explainer projects: an animated short rendered by the claude-video engine (Remotion), its
storyboard written by Claude Code from the project's topic. Each step shells out to the engine
and copies what the dashboard shows into the project dir."""

import hashlib
import json
import os
import re
import shutil
import signal
import subprocess
import threading
import wave
from collections.abc import Callable
from difflib import SequenceMatcher
from itertools import pairwise
from pathlib import Path

from reelcraft.ai.models import retrying
from reelcraft.ai.tts import synthesize
from reelcraft.core.errors import ReelcraftError
from reelcraft.media import qc
from reelcraft.media.audio import quietest, split
from reelcraft.media.tools import require
from reelcraft.media.transcribe import Word, _norm, align, transcribe
from reelcraft.pipeline.context import Cancelled, StepContext
from reelcraft.pipeline.steps.render import OUTPUT
from reelcraft.storage import settings
from reelcraft.storage.db import session_scope
from reelcraft.storage.models import Project

STORYBOARD, BRIEF, STILLS = "storyboard.json", "brief.md", "stills"
NOTES = "notes.md"  # Claude's summary of its last storyboard run
REVISION = "revision.txt"  # feedback waiting for the next storyboard run
APPROVAL = "approved.txt"  # hash of the storyboard the user approved before voice + render
QC = "qc.json"  # what the listening check found in the last render
# No style line before the text: Gemini TTS read it aloud. One take is what keeps the intonation.
MIN_HEARD = 0.6  # share of each scene's words Whisper must hear back (numbers aside)
# Whisper writes spoken numbers as digits, so number words never match the script
_NUMBER_WORDS = re.compile(
    r"^(se|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|belas|puluh|"
    r"ratus|ribu|juta|miliar|seratus|seribu|\d+)$"
)
WATCH_SECONDS = 2.0
# The engine ships in this repo; an installed wheel has no copy and needs the setting
BUNDLED = Path(__file__).resolve().parents[4] / "claude-video"

# Style key → what Claude is told; the engine's SKILL.md has a section per special style
STYLES: dict[str, str] = {
    "auto": "pick the preset that fits the topic",
    "kraft-warm": "preset kraft-warm (warm papercut)",
    "pastel-kids": "preset pastel-kids (cheerful papercut)",
    "bold-editorial": "preset bold-editorial (news / business)",
    "night-diorama": "preset night-diorama (dark, cinematic 3D)",
    "vox-detective": "preset vox-detective (investigation collage)",
    "dark-mystery": "preset dark-mystery (dark 2D riddle; SKILL.md 'Dark-mystery style')",
    "mini-city": "preset mini-city (3D city from OpenStreetMap; SKILL.md 'Mini-city style')",
    "geo-map": "preset geo-map, element world-map (flat satellite map with flags; "
    "SKILL.md 'Geo-map style')",
    "globe": "preset geo-map, element globe-map (3D globe; SKILL.md 'Globe-map style')",
}
_RULES = """You run unattended from the reelcraft dashboard: never ask questions; pick sensible
defaults and write them into brief.md. Never run `pnpm tts`, `pnpm sfx` or `pnpm render`: the user
approves the storyboard in the dashboard first. End with a short summary for the user, in
Indonesian: the narration per scene, facts worth double-checking, and any problem.
Scope: create or change files only in projects/{slug}/. Never touch src/, scripts/, other
projects, or anything outside this folder; if the video seems to need new code, say so in the
summary instead."""
_BLOCKED = ["Bash(pnpm tts:*)", "Bash(pnpm sfx:*)", "Bash(pnpm render:*)"]
# Files the engine's own commands may add: flags downloaded by `pnpm geo`
_ENGINE_WRITES = ("public/assets/flags/",)


def _tools(root: Path, name: str) -> list[str]:
    """The workflow up to the approval checkpoint, for this project only: edits inside its
    folder, the engine commands for its slug, and nothing that spends credits."""
    folder = f"/{root}/projects/{name}/**"  # a leading // makes the rule an absolute path
    return [
        "Read", "Glob", "Grep", "WebSearch", "WebFetch", f"Edit({folder})", f"Write({folder})",
        f"Bash(pnpm validate {name})", f"Bash(pnpm props {name}:*)",
        f"Bash(pnpm stills {name}:*)", f"Bash(pnpm geo {name}:*)", f"Bash(pnpm map {name}:*)",
    ]  # fmt: skip


def _changes(root: Path) -> set[str] | None:
    """Changed or new files of the repo holding the engine, relative to the engine; None when
    it isn't in git (then there is nothing to compare against)."""
    out = subprocess.run(
        ["git", "ls-files", "--modified", "--deleted", "--others", "--exclude-standard", "."],
        cwd=root, capture_output=True, text=True, check=False,
    )  # fmt: skip
    if out.returncode != 0:
        return None
    return set(out.stdout.splitlines())


def _guard(root: Path, name: str, before: set[str] | None) -> None:
    """Fail the step if Claude changed anything outside its project folder; nothing is reverted,
    the user decides what to keep."""
    after = _changes(root)
    if before is None or after is None:
        return
    # shortcut: a file that was already dirty before the run and changed again isn't caught;
    # hash the dirty files too if that ever matters
    allowed = (f"projects/{name}/", *_ENGINE_WRITES)
    outside = sorted(f for f in after - before if not f.startswith(allowed))
    if outside:
        raise ReelcraftError(
            "Claude mengubah file di luar folder project: " + ", ".join(outside[:10])
        )


def slug(project_id: str) -> str:
    """The project's folder name in the engine (projects/<slug>/, public/projects/<slug>/)."""
    return f"rc-{project_id[:8]}"


def engine() -> Path:
    with session_scope() as s:
        home = settings.get(s, "claude_video_home") or os.environ.get("CLAUDE_VIDEO_HOME")
    path = Path(home).expanduser() if home else BUNDLED
    package = path / "package.json"
    if not package.is_file() or '"claude-video"' not in package.read_text():
        raise ReelcraftError(
            "Folder claude-video belum diatur. Isi 'claude-video folder' di Settings > Explainer."
        )
    return path


def digest(file: Path) -> str:
    return hashlib.sha256(file.read_bytes()).hexdigest()


def storyboard(ctx: StepContext) -> None:
    """Claude Code writes (or revises, given feedback) brief + storyboard, then checks stills."""
    root, name = engine(), slug(ctx.project_id)
    with session_scope() as s:
        project = s.get(Project, ctx.project_id)
        assert project is not None
        topic, style, extra = project.topic, project.template, project.instructions
        model = settings.get(s, "explainer_model") or "opus"
    if not topic:
        raise ReelcraftError("Isi topik video dulu.")
    revision = ctx.dir / REVISION
    ctx.dir.mkdir(parents=True, exist_ok=True)
    if revision.is_file() and (root / "projects" / name / STORYBOARD).is_file():
        prompt = (
            f"Revise the explainer video `{name}` (projects/{name}/) following "
            f".claude/skills/papercut-video/SKILL.md. The user's feedback:\n\n"
            f"{revision.read_text()}\n\nChange only what the feedback asks for, then run "
            f"`pnpm validate {name}`, `pnpm props {name} --estimate` and "
            f"`pnpm stills {name}` again.\n\n"
            f"{_RULES.format(slug=name)}"
        )
    else:
        # A fresh storyboard: drop what an earlier run for this project left in the engine
        shutil.rmtree(root / "projects" / name, ignore_errors=True)
        shutil.rmtree(root / "public" / "projects" / name, ignore_errors=True)
        prompt = (
            f"Make a 9:16 explainer video with slug `{name}`: read "
            f".claude/skills/papercut-video/SKILL.md and follow it up to the approval checkpoint "
            f"(brief, script, storyboard, validate, props, stills), then stop.\n\n"
            f"Topic / brief:\n{topic}\n\nStyle: {STYLES.get(style, STYLES['auto'])}\n"
            + (f"\nExtra instructions:\n{extra}\n" if extra else "")
            + f"\n{_RULES.format(slug=name)}"
        )
    (ctx.dir / APPROVAL).unlink(missing_ok=True)
    tools = 0
    result: dict[str, object] = {}

    def follow(line: str) -> tuple[int, str] | None:
        nonlocal tools, result
        try:
            event = json.loads(line)
        except ValueError:
            event = {}
        if event.get("type") == "result":
            result = event
        message = event.get("message", {}) if event.get("type") == "assistant" else {}
        for part in message.get("content", []):
            if part.get("type") == "tool_use":
                tools += 1
                args = part.get("input", {})
                detail = args.get("command") or args.get("file_path") or args.get("query") or ""
                return min(5 + tools * 2, 95), f"Claude: {part['name']} {detail}"[:200]
        return None if tools else (1, "Claude sedang membaca workflow…")

    command = [require("claude"), "-p", prompt, "--model", model]
    command += ["--output-format", "stream-json", "--verbose"]
    # Default permission mode: in print mode anything not allowed below is refused, not asked
    command += ["--allowedTools", *_tools(root, name), "--disallowedTools", *_BLOCKED]
    before = _changes(root)
    _run(ctx, command, root, follow)
    _guard(root, name, before)
    if result.get("is_error") or not result:
        raise ReelcraftError(f"Claude gagal: {result.get('result') or 'tanpa hasil'}")
    (ctx.dir / NOTES).write_text(str(result.get("result") or ""))
    if not (root / "projects" / name / STORYBOARD).is_file():
        raise ReelcraftError("Claude selesai tanpa menulis storyboard. Lihat catatan Claude.")
    revision.unlink(missing_ok=True)


def stills(ctx: StepContext) -> None:
    """Validate, estimated timing, key frames; copied here for the dashboard."""
    root, name = engine(), slug(ctx.project_id)
    pnpm = require("pnpm")
    _run(ctx, [pnpm, "-s", "validate", name], root, _say(10, "Memeriksa storyboard…"))
    _run(ctx, [pnpm, "-s", "props", name, "--estimate"], root, _say(20, "Menghitung timing…"))
    _run(ctx, [pnpm, "-s", "stills", name], root, _say(40, "Merender stills…"))
    shutil.rmtree(ctx.dir / STILLS, ignore_errors=True)
    shutil.copytree(root / "public" / "projects" / name / STILLS, ctx.dir / STILLS)
    for file in (STORYBOARD, BRIEF):
        source = root / "projects" / name / file
        if source.is_file():
            shutil.copyfile(source, ctx.dir / file)


def voice(ctx: StepContext) -> None:
    """The narration as one Gemini take, cut per scene in the pauses: one narrator's flow instead
    of a fresh intonation every sentence. Only for the storyboard the user approved, or for an
    Autopilot video (nobody reviews those)."""
    root, name = engine(), slug(ctx.project_id)
    approval, current = ctx.dir / APPROVAL, root / "projects" / name / STORYBOARD
    with session_scope() as s:
        project = s.get(Project, ctx.project_id)
        autopilot = bool(project and project.autopilot)
        whisper = settings.get(s, "whisper_model") or "small"
        spec = (settings.get(s, "tts_model"), settings.get(s, "tts_voice"))
    approved = approval.is_file() and current.is_file() and approval.read_text() == digest(current)
    if not (approved or autopilot):
        raise ReelcraftError("Storyboard belum disetujui. Cek stills lalu klik Approve.")
    scenes = [(sc["id"], sc["narration"]) for sc in json.loads(current.read_text())["scenes"]]
    public = root / "public" / "projects" / name
    timing_file, audio = public / "timing.json", public / "audio"
    key = hashlib.sha256(json.dumps([scenes, spec]).encode()).hexdigest()
    old = json.loads(timing_file.read_text()) if timing_file.is_file() else {}
    if old.get("hash") == key and all(
        (root / "public" / t["file"]).is_file() for t in old["scenes"].values()
    ):
        return  # same narration and voice: nothing to pay for again

    ctx.progress(5, "Membuat suara (Gemini, satu take)…")
    wav = ctx.dir / "voice.wav"
    texts = [text for _, text in scenes]
    wav.write_bytes(retrying(lambda: synthesize("\n\n".join(texts))))
    with wave.open(str(wav)) as w:
        rate, pcm = w.getframerate(), w.readframes(w.getnframes())
    duration = len(pcm) / 2 / rate

    ctx.progress(40, "Timestamp per kata")
    heard = transcribe(wav, whisper, lambda pct: ctx.progress(40 + pct // 2, "Timestamp per kata"))
    per_scene = [text.split() for text in texts]
    script = [w for ws in per_scene for w in ws]
    firsts = [sum(map(len, per_scene[:i])) for i in range(len(per_scene))]
    _check_heard(script, heard, firsts)
    words = align(script, heard, duration)
    # Cut in the silence before each scene's first word
    cuts = [quietest(pcm, rate, (words[f - 1].end + words[f].start) / 2) for f in firsts[1:]]
    starts = [0.0, *cuts]
    shutil.rmtree(audio, ignore_errors=True)
    audio.mkdir(parents=True)
    clips: dict[str, object] = {}
    for (scene_id, text), piece, start, first, ws in zip(
        scenes, split(pcm, rate, cuts), starts, firsts, per_scene, strict=True
    ):
        file = audio / f"{scene_id}-{key[:8]}.wav"
        with wave.open(str(file), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes(piece)
        own = words[first : first + len(ws)]
        clips[scene_id] = {
            **{"text": text, "hash": key, "file": f"projects/{name}/audio/{file.name}"},
            "duration": len(piece) / 2 / rate,
            "words": [
                {"text": w.text, "start": w.start - start, "end": w.end - start} for w in own
            ],
        }
    timing_file.write_text(json.dumps({"gapless": True, "hash": key, "scenes": clips}))


def _check_heard(script: list[str], heard: list[Word], firsts: list[int]) -> None:
    """Every scene must be heard: a skipped or garbled sentence fails the take."""
    said = [_norm(w) for w in script]
    match = SequenceMatcher(None, said, [_norm(h.text) for h in heard], autojunk=False)
    hit = {a + k for a, _, n in match.get_matching_blocks() for k in range(n)}
    scenes = [("", 0, len(script))] + [
        (f" scene {i}", start, end)
        for i, (start, end) in enumerate(pairwise([*firsts, len(script)]), 1)
    ]
    for where, start, end in scenes:
        counted = [j for j in range(start, end) if not _NUMBER_WORDS.match(said[j])]
        # A few words can't judge a scene ("relnya" heard as "realnya", "kilometer" as "km")
        if len(counted) < 4:
            continue
        share = sum(j in hit for j in counted) / len(counted)
        if share < MIN_HEARD:
            raise ReelcraftError(
                f"Suara{where} tidak sesuai naskah ({share:.0%} kata terdengar). "
                "Jalankan Voice lagi."
            )


def render(ctx: StepContext) -> None:
    """Final 1080x1920 video, copied to render.mp4 so publishing works as for reels; then a
    listening check (pauses, SFX level, clicks, loudness) that fails the step on a problem."""
    root, name = engine(), slug(ctx.project_id)
    pnpm = require("pnpm")
    _run(ctx, [pnpm, "-s", "props", name], root, _say(5, "Menyusun timing dari suara…"))
    # shortcut: the engine prints its render percentage without newlines, so it isn't shown;
    # read the output in chunks if a live percentage is wanted
    _run(ctx, [pnpm, "-s", "render", name], root, _say(10, "Merender video (beberapa menit)…"))
    shutil.copyfile(root / "out" / f"{name}.mp4", ctx.dir / OUTPUT)
    ctx.progress(95, "QC audio…")
    props = json.loads((root / "public" / "projects" / name / "props.json").read_text())
    fps = props["fps"]
    speech = [(s / fps, e / fps) for s, e in props["narrationIntervals"]]
    sfx = [x["from"] / fps for sc in props["scenes"] for x in sc["sfx"]]
    issues = qc.check(ctx.dir / OUTPUT, speech, sfx)
    (ctx.dir / QC).write_text(json.dumps(issues, ensure_ascii=False))
    if issues:
        raise ReelcraftError("QC audio gagal:\n- " + "\n- ".join(issues))


def _say(percent: int, message: str) -> Callable[[str], tuple[int, str] | None]:
    return lambda line: (percent, message)


def _run(
    ctx: StepContext,
    command: list[str],
    cwd: Path,
    follow: Callable[[str], tuple[int, str] | None],
) -> None:
    """Run a command, reading its output line by line. A watcher reports progress every few
    seconds even while the command is silent, and kills it on a cancel from the dashboard."""
    proc = subprocess.Popen(
        command,
        cwd=cwd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        start_new_session=True,  # its own process group: pnpm and claude spawn children
    )
    assert proc.stdout is not None
    last = follow("")  # what to report before the first line
    cancelled, done = threading.Event(), threading.Event()

    def watch() -> None:
        while not done.wait(WATCH_SECONDS):
            try:
                if last:
                    ctx.progress(*last)
            except Cancelled:
                cancelled.set()
                os.killpg(proc.pid, signal.SIGTERM)
                return

    watcher = threading.Thread(target=watch, daemon=True)
    watcher.start()
    tail: list[str] = []
    try:
        for line in proc.stdout:
            tail = [*tail[-29:], line.rstrip()]
            last = follow(line) or last
    except BaseException:
        os.killpg(proc.pid, signal.SIGTERM)
        raise
    finally:
        code = proc.wait()
        done.set()
        watcher.join()
    if cancelled.is_set():
        raise Cancelled
    if code != 0:
        output = "\n".join(line for line in tail if not line.startswith("{"))
        name = " ".join(a for a in [Path(command[0]).name, *command[1:4]] if len(a) < 40)
        raise ReelcraftError(f"`{name}` gagal:\n{output}"[:2000])
