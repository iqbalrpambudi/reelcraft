from typing import Literal

from pydantic import BaseModel, Field
from pydantic_ai import Agent, BinaryContent
from pydantic_ai.models import Model

from reelcraft.ai.models import ai_errors

INSTRUCTIONS = """Kamu menentukan apa yang harus tetap terlihat saat shot video landscape dipotong
menjadi frame vertikal 9:16. Pakai narasi yang dibacakan di atas shot itu. Wajah hanya penting bila
shot-nya tentang orang itu (bicara, bereaksi); bila tangan sedang mengerjakan sesuatu, pekerjaannya
yang penting."""


class Region(BaseModel):
    label: str = Field(description="Nama singkat, mis. wajah, tangan, toples")
    box: list[int] = Field(description="[ymin, xmin, ymax, xmax], skala 0-1000")
    weight: int = Field(description="3 = wajib terlihat, 2 = penting, 1 = pelengkap")


class Focus(BaseModel):
    image: int = Field(description="Nomor gambar, mulai dari 1, sesuai urutan")
    focus: Literal["person", "process", "both"] = Field(
        description="person: orangnya yang penting; process: benda atau aksi tangan yang penting, "
        "wajah tidak; both: orang dan prosesnya sama penting"
    )
    regions: list[Region]


class FocusBatch(BaseModel):
    items: list[Focus]


async def focus(model: Model, shots: list[tuple[bytes, str]]) -> list[Focus | None]:
    """One request for (jpeg, narration) pairs; result[i] belongs to shots[i] (None if skipped)."""
    prompt: list[str | BinaryContent] = [f"Ada {len(shots)} gambar."]
    for i, (data, narration) in enumerate(shots, 1):
        prompt += [
            f"Gambar {i}. Narasi: {narration}",
            BinaryContent(data=data, media_type="image/jpeg"),
        ]
    agent = Agent(model, output_type=FocusBatch, instructions=INSTRUCTIONS, retries=2)
    with ai_errors():
        result = await agent.run(prompt)
    by_image = {f.image: f for f in result.output.items}
    return [by_image.get(i) for i in range(1, len(shots) + 1)]
