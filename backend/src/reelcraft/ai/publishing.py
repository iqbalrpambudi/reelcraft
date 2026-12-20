"""Title, caption and hashtags for a finished video, written from its narration."""

from typing import Literal

from pydantic import BaseModel, Field
from pydantic_ai import Agent
from pydantic_ai.models import Model

from reelcraft.ai.models import ai_errors

RULES = """Kamu menulis teks unggahan untuk video short vertikal (Reels, TikTok, YouTube Shorts)
dalam bahasa Indonesia, dari narasi video.

- titles: 3 pilihan judul berbeda gaya (rasa ingin tahu, salah kaprah, fakta), masing-masing
  maksimal 60 karakter, tanpa emoji dan tanpa tanda kutip. Janji judul harus dijawab narasi.
- caption: 2-3 kalimat singkat. Kalimat pertama adalah hook yang berdiri sendiri; boleh ditutup
  satu pertanyaan ke penonton. Maksimal 1-2 emoji.
- hashtags: 8-12 tanpa tanda #, huruf kecil, tanpa spasi; campur yang luas (fyp, faktaunik),
  yang sempit (topik video), dan satu dua yang spesifik prosesnya.

Pakai hanya fakta yang ada di narasi: jangan mengarang angka, tempat, merek, atau klaim
kesehatan. Jangan clickbait yang tidak terbukti di video."""


class Post(BaseModel):
    titles: list[str] = Field(description="Tiga pilihan judul")
    caption: str = Field(description="Caption siap tempel, tanpa hashtag")
    hashtags: list[str] = Field(description="Hashtag tanpa #")


async def write(model: Model, topic: str, narration: str, lang: Literal["en", "id"] = "id") -> Post:
    prompt = f"Topik: {topic or '-'}\n\nNARASI:\n{narration}"
    rules = RULES if lang == "id" else RULES + "\n\nTulis semua teks dalam bahasa Inggris."
    agent = Agent(model, output_type=Post, instructions=rules, retries=2)
    with ai_errors():
        post = (await agent.run(prompt)).output
    # Models add the # anyway; keep one clean form for the UI to render
    tags = [t.strip().lstrip("#").replace(" ", "").lower() for t in post.hashtags]
    post.hashtags = list(dict.fromkeys(t for t in tags if t))
    return post
