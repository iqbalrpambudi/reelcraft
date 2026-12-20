"""Narration segments to a timeline of footage clips. Ported from cliper-pro's matching.py,
keeping what works on the data we have: no embeddings, heatmap or script-named scenes yet."""

import math
import re
from collections import deque
from dataclasses import dataclass
from itertools import pairwise

FPS = 30  # the render's frame rate; every cut lands on a frame
MIN_SHOT, MAX_SHOT = 2.0, 3.5  # shorter flashes, longer drags (and reads as a re-upload)
MAX_SLOWMO = 1.10  # max timeline/source ratio (~0.91x speed) before splitting or reusing instead
SCENE_HEAD_PAD = 0.12  # seconds trimmed off a cut at the start of a shot
SCENE_TAIL_PAD = 0.15  # seconds trimmed off a cut at the end of a shot
MIN_CLIP = 0.4  # shortest slice allowed when splitting a slot to avoid bleeding past a cut
MIN_SPLIT = 0.9  # safely above qc/timeline.py FLASH (0.8s) so splits avoid rounding flashes
MIN_USABLE_SHOT = round(MIN_SPLIT / MAX_SLOWMO, 3)  # ~0.818s usable (~1.1s raw scene)
MIN_REUSE_GAP = 4  # minimum clips between reusing the same scene_id
MAX_SCENE_USES = 2  # max times one scene may appear while other shots can fill the gap

STOPWORDS = {
    *("dan", "di", "ke", "dari", "yang", "ini", "itu", "untuk", "pada", "adalah", "cuma", "bisa"),
    *("lewat", "saat", "lalu", "akan", "jadi", "juga", "dengan"),
    *("the", "and", "in", "to", "of", "a", "is", "for", "on", "at", "by", "with"),
}
CLAUSE_CONNECTORS = {
    "lalu",
    "kemudian",
    "sebelum",
    "setelah",
    "sehingga",
    "agar",
    "supaya",
    "karena",
    "namun",
    "tetapi",
    "tapi",
    "padahal",
    "bahkan",
    "sedangkan",
    "sementara",
    "ketika",
    "saat",
    "dan",
    "atau",
    "yang",
}
# Channel branding, not content: never picked while anything else is left
FILLER_TAGS = {"logo", "branding", "iklan", "intro", "outro", "end screen", "subscribe"}
MAX_CONTIGUOUS_SOURCE = 5.5  # matches qc/timeline.py so follows bonus avoids contiguous runs
CONTIGUOUS_GAP = 0.5  # matches qc/timeline.py

_BOKEH_BG_RE = re.compile(
    r"\b(?:latar(?:\s+belakang)?|background)\b[^.;,\n]{0,30}\b(?:buram|blur|kabur|gelap)\b"
    r"|\b(?:buram|blur|kabur|gelap)\b[^.;,\n]{0,20}\b(?:di\s+)?(?:latar(?:\s+belakang)?|background)\b",
    re.IGNORECASE,
)
_DEFECT_PHRASES = (
    "layar hitam",
    "layar kosong",
    "watermark",
    "subtitle bawaan",
    "hardsub",
    "letterbox",
    "kualitas rendah",
    "pixelated",
)
_DEFECT_RE = re.compile(
    r"\b(?:" + "|".join(re.escape(p) for p in _DEFECT_PHRASES) + r")\b",
    re.IGNORECASE,
)
_PIXELATED_RE = re.compile(
    r"\b(?:gambar|video|foto|visual|resolusi|kualitas)[^.;,\n]{0,20}\bpecah\b",
    re.IGNORECASE,
)
_BLUR_RE = re.compile(r"\b(?:blur|buram)\b", re.IGNORECASE)
_DARK_RE = re.compile(
    r"\b(?:gambar|frame|video|tampilan|pencahayaan|terlalu|sangat)[^.;,\n]{0,20}\bgelap\b"
    r"|\bgelap\s+(?:total|gulita|sekali)\b",
    re.IGNORECASE,
)
_FILLER_DESC_RE = re.compile(
    r"\b(?:end screen|subscribe|logo channel|outro|iklan)\b",
    re.IGNORECASE,
)


def low_quality_reason(description: str | None) -> str | None:
    """Return defect keyword if description indicates unusable footage, ignoring bokeh."""
    if not description:
        return None
    if m := _DEFECT_RE.search(description):
        return m.group(0).lower()
    if _PIXELATED_RE.search(description):
        return "pecah"
    cleaned = _BOKEH_BG_RE.sub(" ", description)
    if m := _BLUR_RE.search(cleaned):
        return m.group(0).lower()
    if _DARK_RE.search(cleaned):
        return "gelap"
    return None


def is_filler(description: str | None, tags: list[str] | None = None) -> bool:
    """True for channel branding, intros, outros, or ads."""
    if tags and ({t.lower().strip() for t in tags} & FILLER_TAGS):
        return True
    return bool(description and _FILLER_DESC_RE.search(description))


def snap(t: float) -> float:
    return round(round(t * FPS) / FPS, 4)


@dataclass
class Shot:
    """A scene that can be cut in: its place in the source and what Tag saw in it."""

    id: str
    media_id: str
    start: float
    end: float
    text: str  # description + tags
    filler: bool = False
    low_quality: bool = False


@dataclass
class Window:
    start: float
    end: float
    text: str
    segment: int  # index of the narration segment it starts in


@dataclass
class Clip:
    scene_id: str
    media_id: str
    source_start: float
    source_end: float  # the renderer fits source_end - source_start into end - start
    start: float  # on the timeline
    end: float
    text: str
    segment: int
    reused: bool = False  # True when replaying shown frames (render adds zoom)


def _split_cuts(
    lo: float, hi: float, n: int, words: list[tuple[float, float, str]] | None
) -> list[float]:
    """Choose n-1 interior cut points between lo and hi, preferring punctuation, connectors,
    and speech pauses when word timings are available."""
    cuts = [lo]
    for k in range(1, n):
        prev = cuts[-1]
        min_t = prev + MIN_SHOT
        max_t = min(prev + MAX_SHOT, hi - (n - k) * MIN_SHOT)
        ideal = lo + (hi - lo) * k / n
        best_t: float | None = None
        best_cost = float("inf")
        if words and len(words) >= 2:
            for j in range(1, len(words)):
                w_prev, w_curr = words[j - 1], words[j]
                t = snap((w_prev[1] + w_curr[0]) / 2)
                if not (min_t - 1e-6 <= t <= max_t + 1e-6):
                    continue
                bonus = 0.0
                if w_prev[2].endswith((",", ";", ".", "?", "!", ")")):
                    bonus += 0.6
                if w_curr[2].lower().strip(",.;?!") in CLAUSE_CONNECTORS:
                    bonus += 0.35
                if w_curr[0] - w_prev[1] >= 0.08:
                    bonus += 0.3
                cost = abs(t - ideal) - bonus
                if cost < best_cost:
                    best_cost = cost
                    best_t = t
        if best_t is None:
            best_t = snap(min(max(ideal, min_t), max(min_t, max_t)))
        cuts.append(best_t)
    cuts.append(hi)
    return cuts


def windows(
    segments: list[tuple[float, float, str]],
    duration: float,
    segment_words: list[list[tuple[float, float, str]]] | None = None,
) -> list[Window]:
    """Gapless shot slots over the narration: cuts sit in the pause between sentences; short
    sentences share a slot, long ones are split at clause/word boundaries when word timings are
    provided so no slot is outside MIN_SHOT..MAX_SHOT."""
    spans = []
    for i, (start, end, text) in enumerate(segments):
        before = segments[i - 1][1] if i else None
        after = segments[i + 1][0] if i < len(segments) - 1 else None
        lo = 0.0 if before is None else (before + start) / 2 if start > before else start
        hi = max(end, duration) if after is None else (end + after) / 2 if after > end else end
        spans.append((snap(lo), snap(hi), text, i))

    out: list[Window] = []
    open_: list[tuple[float, float, str, int]] = []
    w_start = 0.0
    for lo, hi, text, i in spans:
        if hi - lo > MAX_SHOT and hi - lo >= 2 * MIN_SHOT:
            if open_:
                out.append(Window(w_start, lo, " ".join(s[2] for s in open_), open_[0][3]))
                open_ = []
            length = hi - lo
            n = min(int(length // MIN_SHOT), max(2, round(length / ((MIN_SHOT + MAX_SHOT) / 2))))
            seg_ws = segment_words[i] if segment_words and i < len(segment_words) else None
            cuts = _split_cuts(lo, hi, n, seg_ws)
            out += [Window(a, b, text, i) for a, b in pairwise(cuts)]
            w_start = hi
            continue
        if not open_:
            w_start = lo if not out else out[-1].end
        open_.append((lo, hi, text, i))
        if hi - w_start >= MIN_SHOT:
            out.append(Window(w_start, hi, " ".join(s[2] for s in open_), open_[0][3]))
            open_ = []
    if open_:
        text = " ".join(s[2] for s in open_)
        if out and open_[-1][1] - w_start < MIN_SHOT:
            out[-1].end, out[-1].text = open_[-1][1], f"{out[-1].text} {text}"
        else:
            out.append(Window(w_start, open_[-1][1], text, open_[0][3]))
    for a, b in pairwise(out):  # exactly continuous, whatever rounding did
        b.start = a.end
    if out:
        out[0].start = 0.0
    if segment_words and out:
        flat = [(ws, we, wt) for seg_ws in segment_words for ws, we, wt in seg_ws]
        for idx, w in enumerate(out):
            last = idx == len(out) - 1
            spoken = [
                wt
                for ws, we, wt in flat
                if (w.start <= (ws + we) / 2 <= w.end if last else w.start <= (ws + we) / 2 < w.end)
            ]
            if spoken:
                w.text = " ".join(spoken)
    return out


def _stems_id(token: str) -> set[str]:
    """Lightweight Indonesian root variants for lexical matching."""
    out = {token}
    base = token
    for suf in ("nya", "kan", "an", "i"):
        if base.endswith(suf) and len(base) - len(suf) >= 4:
            base = base[: -len(suf)]
            out.add(base)
            break
    for pre, repl in (
        ("meng", "k"),
        ("meng", ""),
        ("meny", "s"),
        ("mem", "p"),
        ("mem", ""),
        ("men", "t"),
        ("men", ""),
        ("me", ""),
        ("peng", "k"),
        ("peng", ""),
        ("peny", "s"),
        ("pem", "p"),
        ("pen", "t"),
        ("di", ""),
        ("ber", ""),
        ("ter", ""),
        ("pe", ""),
    ):
        if base.startswith(pre) and len(base) - len(pre) + len(repl) >= 4:
            out.add(repl + base[len(pre) :])
    return out


def _words(text: str) -> set[str]:
    tokens = [w for w in re.findall(r"\w+", text.lower()) if w not in STOPWORDS]
    out: set[str] = set()
    for t in tokens:
        out |= _stems_id(t)
    return out - STOPWORDS


def _usable(shot: Shot) -> tuple[float, float]:
    """The shot minus a few frames at each cut, so no clip starts or ends on a flash."""
    start = shot.start + (SCENE_HEAD_PAD if shot.start > 0.15 else 0.033)
    end = shot.end - SCENE_TAIL_PAD
    if end - start < MIN_CLIP:
        # Very short shot: keep strictly inside raw shot bounds without overflowing past shot.end
        mid = (shot.start + shot.end) / 2
        half = max(0.0, (shot.end - shot.start) / 2 - 0.033)
        start, end = mid - half, mid + half
    return round(max(shot.start, start), 3), round(min(shot.end, max(start, end)), 3)


def _clamp_to_shot(lo: float, hi: float, shot: Shot) -> tuple[float, float]:
    """Snap source bounds to frames while strictly staying inside [shot.start, shot.end]."""
    min_s = math.ceil(shot.start * FPS - 1e-9) / FPS
    max_e = math.floor(shot.end * FPS + 1e-9) / FPS
    s = min(max(snap(lo), min_s), max_e)
    e = min(max(snap(hi), s), max_e)
    return round(s, 4), round(e, 4)


def _fit(usable: float, target: float) -> float:
    """How well a shot of `usable` seconds fills a slot: a little spare beats an exact fit
    (room for a 1.06x speed-up); reject micro-cuts that cannot fill a slot at natural speed."""
    if usable < MIN_USABLE_SHOT:
        return 0.01
    if target < 2 * MIN_SPLIT and usable * MAX_SLOWMO < target:
        return 0.02
    if usable >= target * 1.08:
        return 1.18
    if usable >= target:
        return 1.08
    return 0.9 if usable * MAX_SLOWMO >= target else 0.35


def corridors(
    wins: list[Window], shots: list[Shot], pinned: dict[int, str] | None
) -> dict[int, tuple[int, int]]:
    """Allowed (lo_idx, hi_idx) inclusive indices into `shots` for each window index.
    Pinned opener windows are locked to (p, p); HOOK (seg 0) follow-ups may use the full pool;
    later segments stay strictly between pin[seg] and the next pin."""
    if not wins or not shots:
        return {}
    idx_by_id = {s.id: i for i, s in enumerate(shots)}
    pin_idx = {seg: idx_by_id[sid] for seg, sid in (pinned or {}).items() if sid in idx_by_id}
    first_win: dict[int, int] = {}
    for i, w in enumerate(wins):
        first_win.setdefault(w.segment, i)
    out: dict[int, tuple[int, int]] = {}
    last_idx = len(shots) - 1
    for i, w in enumerate(wins):
        if i == first_win[w.segment] and w.segment in pin_idx:
            p = pin_idx[w.segment]
            out[i] = (p, p)
        elif w.segment == 0:
            out[i] = (0, last_idx)
        else:
            if w.segment in pin_idx:
                lo = pin_idx[w.segment] + 1
            else:
                earlier = [p + 1 for seg, p in pin_idx.items() if 1 <= seg < w.segment]
                lo = max(earlier) if earlier else 0
            later = [p - 1 for seg, p in pin_idx.items() if seg > w.segment]
            hi = min(later) if later else last_idx
            out[i] = (lo, hi)
    return out


def _can_absorb(
    prev: Clip,
    end: float,
    shot_ends: dict[str, float],
    run_span: float,
) -> bool:
    """True if extending `prev` through `end` stays within MAX_SLOWMO and MAX_CONTIGUOUS_SOURCE."""
    if prev.scene_id not in shot_ends:
        return False
    avail = shot_ends[prev.scene_id] - prev.source_start
    if avail <= 0 or (end - prev.start) / avail > MAX_SLOWMO:
        return False
    speed = (prev.source_end - prev.source_start) / max(prev.end - prev.start, 0.001)
    want_end = min(prev.source_start + (end - prev.start) * speed, shot_ends[prev.scene_id])
    extra = max(0.0, want_end - prev.source_end)
    return run_span + extra <= MAX_CONTIGUOUS_SOURCE


def _unseen_intervals(
    u_lo: float, u_hi: float, used_ranges: list[tuple[float, float]], buffer: float = 0.15
) -> list[tuple[float, float]]:
    """Sub-intervals of [u_lo, u_hi] not yet covered by `used_ranges` (with a small buffer)."""
    if not used_ranges:
        return [(u_lo, u_hi)]
    blocked = sorted(
        (max(u_lo, a - buffer), min(u_hi, b + buffer))
        for a, b in used_ranges
        if b > u_lo and a < u_hi
    )
    free: list[tuple[float, float]] = []
    cur = u_lo
    for a, b in blocked:
        if a > cur:
            free.append((cur, a))
        cur = max(cur, b)
    if cur < u_hi:
        free.append((cur, u_hi))
    return free


def _pick_source_slice(
    shot: Shot, slot: float, used_ranges: list[tuple[float, float]]
) -> tuple[float, float, bool]:
    """Choose (lo, hi, reused) inside `shot`: prefer an unseen sub-slice of a long scene before
    replaying frames. Returns reused=True only when frames overlap a prior use."""
    u_lo, u_hi = _usable(shot)
    usable_len = u_hi - u_lo
    speed = 1.06 if usable_len >= slot * 1.06 else 1.0
    length = min(usable_len, slot * speed)
    if not used_ranges:
        if usable_len >= slot * 2.1:
            # Long scene: play the opening portion first so the remainder stays fresh for reuse
            return u_lo, u_lo + length, False
        lo = u_lo + (usable_len - length) / 2
        return lo, lo + length, False
    need = min(slot, usable_len) / MAX_SLOWMO
    unseen = _unseen_intervals(u_lo, u_hi, used_ranges)
    best_free = max(unseen, key=lambda iv: iv[1] - iv[0], default=None)
    if best_free and best_free[1] - best_free[0] >= need:
        f_lo, f_hi = best_free
        f_len = f_hi - f_lo
        take = min(f_len, slot * (1.06 if f_len >= slot * 1.06 else 1.0))
        lo = f_lo + (f_len - take) / 2
        return lo, lo + take, False
    lo = u_lo + (usable_len - length) / 2
    return lo, lo + length, True


def _pick_reuse(
    pool: list[Shot],
    prev: Clip | None,
    slot: float,
    lo_p: float,
    narration: set[str],
    texts: dict[str, set[str]],
    pos_of: dict[str, float],
    used_ranges: dict[str, list[tuple[float, float]]],
    use_count: dict[str, int],
    last_used_idx: dict[str, int],
    clip_count: int,
) -> Shot | None:
    """Pick the smoothest shot to reuse when fresh in-corridor footage cannot fill `slot` at
    natural speed. Respects cooldown (never back-to-back), favours unseen sub-slices, clean
    quality, lexical match, and proximity to the current story position."""
    prev_id = prev.scene_id if prev else None
    need_full = slot / MAX_SLOWMO
    for min_gap, max_uses in (
        (MIN_REUSE_GAP, MAX_SCENE_USES),
        (2, MAX_SCENE_USES),
        (2, 999),
    ):
        best: Shot | None = None
        best_score = -1.0
        for s in pool:
            if s.filler or s.id == prev_id:
                continue
            if clip_count - last_used_idx.get(s.id, -999) < min_gap:
                continue
            uses = use_count.get(s.id, 0)
            if uses >= max_uses:
                continue
            u_lo, u_hi = _usable(s)
            u_len = u_hi - u_lo
            if u_len < MIN_USABLE_SHOT:
                continue
            if slot < 2 * MIN_SPLIT and u_len * MAX_SLOWMO < slot:
                continue
            unseen = _unseen_intervals(u_lo, u_hi, used_ranges.get(s.id, []))
            has_fresh_slice = any(b - a >= min(need_full, u_len) for a, b in unseen)
            fresh_bonus = 2.0 if has_fresh_slice else 1.0
            quality = 0.25 if s.low_quality else 1.0
            lex = len(narration & texts[s.id]) / len(narration) if narration and texts[s.id] else 0
            relevance = 0.5 + 0.5 * min(1.0, lex * 2.5)
            prox = 1.0 / (1.0 + abs(pos_of[s.id] - lo_p) * 3.0)
            use_pen = 1.0 / (1.0 + uses * 0.6)
            fit_bonus = 1.2 if u_len * MAX_SLOWMO >= slot else 0.7
            score = fresh_bonus * quality * relevance * prox * use_pen * fit_bonus
            if score > best_score:
                best, best_score = s, score
        if best is not None:
            return best
    return None


def match(
    wins: list[Window],
    shots: list[Shot],
    media_length: dict[str, float],
    pinned: dict[int, str] | None = None,
    preferred: dict[int, str] | None = None,
) -> list[Clip]:
    """Pick a shot per window: words in common with the narration, not used before, long enough
    for the slot at natural speed, and moving forward through the footage like the story does.
    When fresh in-corridor shots cannot fill a slot without slowing down unnaturally, smoothly
    reuses an earlier shot (preferring unseen sub-slices of long scenes and respecting cooldown).
    `pinned` maps a narration segment to the scene its script line was written for: it opens that
    segment. `preferred` optionally maps a window index to a suggested scene_id (e.g. from LLM)."""
    if not wins or not shots:
        return []
    pool = [s for s in shots if not s.filler] or shots
    # Position of every shot in all footage played back to back, 0..1
    offset, total = {}, 0.0
    for m in dict.fromkeys(s.media_id for s in shots):
        offset[m] = total
        total += media_length.get(m, max(s.end for s in shots if s.media_id == m))
    total = max(total, 1.0)
    single_media = len(offset) == 1
    strict_order = single_media and len(shots) > 4
    progress = 0.0
    media_progress: dict[str, float] = {}
    used: set[str] = set()
    used_ranges: dict[str, list[tuple[float, float]]] = {}
    use_count: dict[str, int] = {}
    last_used_idx: dict[str, int] = {}
    clips: list[Clip] = []
    texts = {s.id: _words(s.text) for s in pool}
    by_id = {s.id: s for s in shots}
    pos_of = {s.id: (offset[s.media_id] + s.start) / total for s in shots}
    shot_ends = {s.id: _usable(s)[1] for s in shots}
    pinned = {i: sid for i, sid in (pinned or {}).items() if sid in by_id}
    reserved = set(pinned.values())
    preferred = preferred or {}
    audio = max(wins[-1].end, 1.0)

    def next_pin_p(seg: int) -> float | None:
        if not strict_order or seg < 1:
            return None
        later = [pos_of[pinned[k]] for k in pinned if k > seg]
        return min(later) if later else None

    queue: deque[tuple[int | None, Window]] = deque(enumerate(wins))
    run_start_media: str | None = None
    run_src_start = 0.0
    run_src_end = 0.0

    def current_run_span() -> float:
        return max(0.0, run_src_end - run_src_start) if run_start_media is not None else 0.0

    while queue:
        win_idx, win = queue.popleft()
        slot = win.end - win.start
        target = max(slot, MIN_CLIP)
        p_win = (win.start + win.end) / (2 * audio)
        narration = _words(win.text)
        prev = clips[-1] if clips else None
        prev_end = by_id[prev.scene_id].end if prev and prev.scene_id in by_id else 0.0
        hi_p = next_pin_p(win.segment)
        lo_p = progress

        forced = (
            by_id.get(pinned.get(win.segment, ""))
            if not prev or prev.segment != win.segment
            else None
        )
        # Never stretch a legacy micro-cut pin into unnatural slow-mo
        if forced is not None:
            fu_lo, fu_hi = _usable(forced)
            if fu_hi - fu_lo < MIN_USABLE_SHOT:
                forced = None
        pref_shot = None
        if not forced and win_idx is not None:
            pref_id = preferred.get(win_idx)
            cand = by_id.get(pref_id) if pref_id else None
            if cand and cand.id not in used and cand.id not in reserved and not cand.filler:
                cu_lo, cu_hi = _usable(cand)
                cu_len = cu_hi - cu_lo
                playable = cu_len >= MIN_USABLE_SHOT and (
                    slot >= 2 * MIN_SPLIT or cu_len * MAX_SLOWMO >= slot
                )
                p_cand = pos_of[cand.id]
                in_corridor = (
                    win.segment == 0
                    or not strict_order
                    or (p_cand >= lo_p - 0.005 and (hi_p is None or p_cand < hi_p - 1e-6))
                )
                if (
                    playable
                    and in_corridor
                    and (
                        single_media or cand.start >= media_progress.get(cand.media_id, 0.0) - 0.05
                    )
                ):
                    pref_shot = cand

        best, best_score = pool[0], -1.0
        for s in [] if (forced or pref_shot) else pool:
            lex = len(narration & texts[s.id]) / len(narration) if narration and texts[s.id] else 0
            relevance = 0.25 + 0.75 * min(1.0, lex * 2.5)
            fresh = 0.01 if prev and s.id == prev.scene_id else 0.03 if s.id in used else 1.0
            fresh *= 0.02 if s.id in reserved else 1.0  # kept for the line written about it
            quality = 0.25 if s.low_quality else 1.0
            lo, hi = _usable(s)
            fit = _fit(hi - lo, target)
            p = pos_of[s.id]
            if win.segment == 0 and 0 in pinned:
                # HOOK follow-ups draw from the whole story rather than leaking to p=0.0
                hook_p = pos_of[pinned[0]]
                order = 1.0 + 0.15 * max(0.0, 1 - abs(p - hook_p) * 3.0)
            elif strict_order:
                if p < lo_p - 0.005:
                    # Prefer nearest neighbouring shot only if the corridor is empty
                    order = 0.04 / (1.0 + abs(p - lo_p) * 10.0)
                elif hi_p is not None and p >= hi_p - 1e-6:
                    # Prefer nearest shot when the corridor is empty (stay far below in-corridor)
                    order = 0.02 / (1.0 + abs(p - hi_p) * 10.0)
                elif hi_p is not None and hi_p > lo_p:
                    # Prefer staying near expected progression inside [lo_p..hi_p]
                    mid_p = (lo_p + hi_p) / 2
                    order = 1.05 + 0.25 * max(0.0, 1 - abs(mid_p - p) / max(hi_p - lo_p, 0.01))
                else:
                    order = 1.05 + 0.3 * max(0.0, 1 - abs(p_win - p) * 2.5)
            else:
                m_prog = media_progress.get(s.media_id, 0.0)
                order = 0.04 if s.start < m_prog - 0.05 else 1.05
            gap = s.start - prev_end if prev and s.media_id == prev.media_id else -1
            continues_run = (
                prev is not None
                and s.media_id == run_start_media
                and 0.0 <= lo - run_src_end <= CONTIGUOUS_GAP
            )
            if continues_run and current_run_span() + min(hi - lo, slot) > MAX_CONTIGUOUS_SOURCE:
                follow_mult = 0.35
            elif prev is not None and prev.segment == win.segment and CONTIGUOUS_GAP < gap <= 15:
                follow_mult = 1.25
            else:
                follow_mult = 1.0
            score = relevance * fresh * quality * fit * order * follow_mult
            if score > best_score:
                best, best_score = s, score
        best = forced or pref_shot or best
        p_best = pos_of[best.id]
        bu_lo, bu_hi = _usable(best)
        best_u = bu_hi - bu_lo
        not_playable = best_u < MIN_USABLE_SHOT or (
            slot < 2 * MIN_SPLIT and best_u * MAX_SLOWMO < slot
        )
        behind = win.segment > 0 and strict_order and p_best < lo_p - 0.005
        past_pin = win.segment > 0 and strict_order and hi_p is not None and p_best >= hi_p - 1e-6
        reused_pick = False
        if not forced and prev and (best.id in used or behind or past_pin or not_playable):
            if _can_absorb(prev, win.end, shot_ends, current_run_span()):
                old_src_end = prev.source_end
                _extend(prev, win.end, win.text, media_length, shot_ends)
                if prev.media_id == run_start_media:
                    run_src_end = max(run_src_end, prev.source_end)
                else:
                    run_start_media, run_src_start, run_src_end = (
                        prev.media_id,
                        prev.source_start,
                        max(old_src_end, prev.source_end),
                    )
                prev_ranges = used_ranges.get(prev.scene_id)
                if prev_ranges:
                    prev_ranges[-1] = (prev.source_start, prev.source_end)
                continue
            cand_reuse = _pick_reuse(
                pool,
                prev,
                slot,
                lo_p,
                narration,
                texts,
                pos_of,
                used_ranges,
                use_count,
                last_used_idx,
                len(clips),
            )
            if cand_reuse is not None:
                best = cand_reuse
                p_best = pos_of[best.id]
                reused_pick = True
        used.add(best.id)
        if forced:  # the script knows where the story is; the opener may show the ending first
            if win.segment >= 1:
                progress = p_best
                media_progress[best.media_id] = max(
                    media_progress.get(best.media_id, 0.0), best.start
                )
        elif not reused_pick and win.segment >= 1 and not past_pin:
            progress = max(progress, min(p_best, hi_p if hi_p is not None else p_best))
            media_progress[best.media_id] = max(media_progress.get(best.media_id, 0.0), best.start)
        lo, hi, is_reused = _pick_source_slice(best, slot, used_ranges.get(best.id, []))
        usable_len = hi - lo
        u_lo, u_hi = _usable(best)
        full_usable = u_hi - u_lo
        clip_end = win.end
        if usable_len * MAX_SLOWMO < slot and len(pool) > 1:
            # Shot is shorter than the slot even with gentle slow-mo: play only what fits
            # at natural speed inside its scene boundary, then fill the rest with another shot.
            max_play = snap(min(usable_len, full_usable) * MAX_SLOWMO)
            rem = win.end - (win.start + max_play)
            if rem < MIN_SPLIT and slot >= 2 * MIN_SPLIT:
                max_play = snap(slot - MIN_SPLIT)
                rem = win.end - (win.start + max_play)
            if max_play >= MIN_SPLIT - 1e-6 and rem >= MIN_SPLIT - 1e-6:
                clip_end = snap(win.start + max_play)
                queue.appendleft((None, Window(clip_end, win.end, win.text, win.segment)))
        src_start, src_end = _clamp_to_shot(lo, hi, best)
        used_ranges.setdefault(best.id, []).append((src_start, src_end))
        use_count[best.id] = use_count.get(best.id, 0) + 1
        last_used_idx[best.id] = len(clips)
        if best.media_id == run_start_media and 0.0 <= src_start - run_src_end <= CONTIGUOUS_GAP:
            run_src_end = max(run_src_end, src_end)
        else:
            run_start_media, run_src_start, run_src_end = best.media_id, src_start, src_end
        clips.append(
            Clip(
                best.id,
                best.media_id,
                src_start,
                src_end,
                win.start,
                clip_end,
                win.text,
                win.segment,
                reused=is_reused,
            )
        )
    return heal(clips, media_length, shot_ends, pinned=pinned)


def _extend(
    clip: Clip,
    end: float,
    text: str,
    media_length: dict[str, float],
    shot_ends: dict[str, float] | None = None,
) -> None:
    """Grow a clip over the next slot by playing more of its source, never past its scene end."""
    speed = (clip.source_end - clip.source_start) / max(clip.end - clip.start, 0.001)
    clip.end = end
    if text not in clip.text:
        clip.text = f"{clip.text} {text}"
    want = clip.source_start + (end - clip.start) * speed
    limit = media_length.get(clip.media_id, want)
    if shot_ends and clip.scene_id in shot_ends:
        limit = min(limit, shot_ends[clip.scene_id])
    clip.source_end = max(clip.source_start, snap(min(want, limit)))


def heal(
    clips: list[Clip],
    media_length: dict[str, float],
    shot_ends: dict[str, float] | None = None,
    pinned: dict[int, str] | None = None,
) -> list[Clip]:
    """No clip shorter than MIN_CLIP (or MIN_SHOT when its neighbour can absorb it cleanly):
    it merges into the one before (the first absorbs the next), protecting pinned openers."""
    out: list[Clip] = []
    for c in clips:
        if out and c.end - c.start < MIN_SHOT:
            is_pinned_opener = (
                pinned is not None
                and pinned.get(c.segment) == c.scene_id
                and c.segment != out[-1].segment
                and c.end - c.start >= MIN_SPLIT
            )
            if is_pinned_opener:
                out.append(c)
                continue
            if shot_ends and out[-1].scene_id in shot_ends:
                # Don't merge if doing so would force the previous shot into excessive slow-mo
                avail = shot_ends[out[-1].scene_id] - out[-1].source_start
                new_slot = c.end - out[-1].start
                if avail > 0 and new_slot / avail > MAX_SLOWMO:
                    out.append(c)
                    continue
                # Don't extend into frames already played by another clip of the same scene
                speed = (out[-1].source_end - out[-1].source_start) / max(
                    out[-1].end - out[-1].start, 0.001
                )
                want_end = min(out[-1].source_start + new_slot * speed, shot_ends[out[-1].scene_id])
                if any(
                    o is not out[-1]
                    and o is not c
                    and o.scene_id == out[-1].scene_id
                    and o.source_start < want_end
                    and o.source_end > out[-1].source_start
                    for o in clips
                ):
                    out.append(c)
                    continue
            _extend(out[-1], c.end, c.text, media_length, shot_ends)
        else:
            out.append(c)
    if len(out) > 1 and out[0].end - out[0].start < MIN_SHOT:
        first, second = out[0], out[1]
        second_pinned = (
            pinned is not None
            and pinned.get(second.segment) == second.scene_id
            and second.segment != first.segment
            and second.end - second.start >= MIN_SPLIT
        )
        can_merge = not second_pinned
        if can_merge and shot_ends and first.scene_id in shot_ends:
            avail = shot_ends[first.scene_id] - first.source_start
            can_merge = avail > 0 and (second.end - first.start) / avail <= MAX_SLOWMO
        if can_merge:
            out.pop(1)
            _extend(first, second.end, second.text, media_length, shot_ends)
    return out
