"""LLM-assisted shot matching: map narration clauses to the best visually matching scene inside
each slot's chronological corridor."""

from pydantic import BaseModel, Field
from pydantic_ai import Agent
from pydantic_ai.models import Model

from reelcraft.ai.models import ai_errors

INSTRUCTIONS = """Kamu adalah editor video pendek. Tugasmu memilih nomor scene terbaik untuk setiap
SLOT NARASI yang belum terkunci berdasarkan kecocokan MAKNA antara klausa yang sedang diucapkan
(aksi, benda, tahap proses) dan deskripsi visual scene.

ATURAN:
1. Untuk setiap slot yang TIDAK terkunci, pilih tepat satu nomor scene di dalam rentang #lo..#hi.
2. Jangan memilih nomor scene yang sudah dipakai oleh slot lain atau yang TERKUNCI.
3. Untuk segmen >= 1, pilih nomor scene secara kronologis (menaik) antar slot yang berurutan.
4. Hindari scene buram, gelap berlebihan, kosong, logo, atau branding.
5. Utamakan scene yang durasinya cukup untuk durasi slot agar tidak patah atau terlalu lambat.
6. Untuk slot segmen 0 (HOOK), boleh mengambil gambar paling menarik dari seluruh daftar scene.
7. Jangan mengembalikan slot yang bertanda TERKUNCI atau DILEWATI."""


class SlotPick(BaseModel):
    slot: int = Field(description="Nomor slot (0-based) sesuai daftar SLOT NARASI")
    scene: int = Field(description="Nomor scene (0-based) sesuai DAFTAR SCENE")


class ShotPlan(BaseModel):
    picks: list[SlotPick]


def _ts(seconds: float) -> str:
    return f"{int(seconds // 60):02d}:{int(seconds % 60):02d}"


async def choose(
    model: Model,
    slots: list[tuple[int, float, int, str, int | None, tuple[int, int]]],
    scenes: list[tuple[int, float, float, str]],
) -> dict[int, int]:
    """Return validated {slot_idx: scene_idx} picks for unlocked narration slots.

    `slots`: (slot_idx, duration, segment, clause_text, locked_scene_idx_or_none, (lo_idx, hi_idx))
    `scenes`: (scene_idx, start_sec, duration_sec, text_with_tags)
    """
    if not slots or not scenes:
        return {}
    scene_lines = [
        f"#{idx} | {_ts(start)} ({dur:.1f}s) | {text[:160]}" for idx, start, dur, text in scenes
    ]
    slot_lines = []
    locked_scenes: set[int] = set()
    allowed: dict[int, tuple[int, int]] = {}
    for slot_idx, dur, seg, text, locked, (lo, hi) in slots:
        if locked is not None:
            locked_scenes.add(locked)
            slot_lines.append(
                f'Slot {slot_idx} | {dur:.1f}s | seg {seg} | "{text[:140]}" | TERKUNCI #{locked}'
            )
        elif lo > hi:
            slot_lines.append(
                f'Slot {slot_idx} | {dur:.1f}s | seg {seg} | "{text[:140]}" | DILEWATI'
            )
        else:
            allowed[slot_idx] = (lo, hi)
            slot_lines.append(
                f'Slot {slot_idx} | {dur:.1f}s | seg {seg} | "{text[:140]}" | rentang #{lo}..#{hi}'
            )
    if not allowed:
        return {}
    prompt = (
        "DAFTAR SCENE (nomor | waktu (durasi) | isi):\n"
        + "\n".join(scene_lines)
        + "\n\nSLOT NARASI (nomor | durasi | segmen | klausa | aturan):\n"
        + "\n".join(slot_lines)
        + "\n\nPilih satu scene terbaik untuk setiap slot yang memiliki 'rentang #lo..#hi'."
    )
    agent = Agent(model, output_type=ShotPlan, instructions=INSTRUCTIONS, retries=2)
    with ai_errors():
        result = await agent.run(prompt)
    valid_indices = {idx for idx, _, _, _ in scenes}
    used = set(locked_scenes)
    out: dict[int, int] = {}
    for pick in result.output.picks:
        bounds = allowed.get(pick.slot)
        if bounds is None or pick.slot in out:
            continue
        lo, hi = bounds
        if pick.scene not in valid_indices or not (lo <= pick.scene <= hi) or pick.scene in used:
            continue
        out[pick.slot] = pick.scene
        used.add(pick.scene)
    return out
