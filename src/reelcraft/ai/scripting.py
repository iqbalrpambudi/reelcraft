"""Narration in two small jobs, as in cliper-pro: the model names one story inside the footage,
code picks the shots, then the model writes one spoken line per shot in a fixed role."""

from pydantic import BaseModel, Field
from pydantic_ai import Agent
from pydantic_ai.models import Model

from reelcraft.ai.models import ai_errors

# Preset narration styles; a project picks one and may add its own instructions on top
TEMPLATES: dict[str, str] = {
    "fakta": "Video fakta menarik. Buka dengan fakta paling mengejutkan sebagai hook, lalu "
    "3-5 fakta singkat yang saling menyambung, tutup dengan pertanyaan untuk penonton.",
    "cerita": "Cerita singkat bergaya storytelling. Buka dengan situasi yang bikin penasaran, "
    "bangun ketegangan, akhiri dengan twist atau pelajaran.",
    "listicle": "Daftar top N. Sebutkan jumlahnya di awal, satu poin per segmen, "
    "simpan yang paling menarik untuk terakhir.",
    "edukasi": "Penjelasan edukatif. Mulai dari pertanyaan yang sering ditanyakan orang, "
    "jelaskan langkah demi langkah dengan bahasa sederhana, tutup dengan ringkasan satu kalimat.",
    "bebas": "",  # instructions of the project are the whole template
}

WORDS_PER_SEC = 2.5

STORY = """Ini daftar scene dari video sumber (nomor | waktu | isi).
{scenes}

{source}{topic}
Pilih SATU rentang scene berurutan yang menceritakan satu subjek atau satu proses dari awal sampai
hasilnya, minimal {n} scene. Kalau video memuat beberapa subjek (mis. panen kubis lalu panen apel),
pilih satu saja{which}. Rentang mencakup seluruh proses subjek itu, dari persiapan sampai hasil;
jangan memotongnya di tengah. Lewati pembuka yang tidak membahas subjek itu.
hook: nomor scene di dalam rentang itu yang paling memikat untuk detik pertama, biasanya hasil akhir
atau momen puncaknya. topic: subjek dan prosesnya dalam satu kalimat, hanya dari yang terlihat dan
dari judul atau deskripsi sumber."""

RULES = """Kamu penulis naskah narasi video pendek vertikal (Reels, Shorts, TikTok) tentang SATU
subjek atau proses. Satu narator menceritakan satu cerita utuh: apa yang dikerjakan, untuk apa,
bagaimana caranya, dan hasilnya.
- Isi `core` dulu: satu kalimat tentang apa yang dikerjakan di video, tujuannya, dan hasilnya.
- Segmen ke-k dibacakan saat GAMBAR ke-k tampil dan menjalankan PERAN gambar itu. Jumlah segmen
  sama persis dengan jumlah gambar: jangan menambah, menggabung, atau menggeser.
- PEMBUKA: hook sesuai GAYA yang membuat penonton ingin terus menonton: sebut subjeknya dan hal
  paling unik yang terlihat (hasil akhirnya, caranya), bukan manfaat atau nasihat umum. Kalimat
  ini yang pertama kali didengar: jangan diawali kata sambung (menariknya, selain itu, lalu, nah).
  APA & KENAPA: nama kegiatan atau benda dan untuk apa. TAHAP: langkah di gambar itu dan alasannya
  (agar, supaya, karena). TANTANGAN: "Namun, ..." risiko nyata di tahap itu dan cara mengatasinya;
  bila tidak ada yang pasti, tulis sebagai TAHAP. HASIL: hasil prosesnya. PENUTUP: menjawab
  pembuka, sesuai GAYA.
- Satu segmen satu kalimat, {lo}-{hi} kata. Bahasa Indonesia lisan yang rapi.
- Ceritakan sebagai lanjutan cerita; jangan mendeskripsikan gambar (warna, cuaca, sudut kamera).
- Tetap di topik. Sebut bahan dan alat seperti di daftar gambar. Alasan boleh dari pengetahuan umum
  yang pasti benar; jangan mengarang angka pasti, tempat, nama orang, atau nama hidangan dan daerah
  yang tidak disebut judul atau deskripsi sumber. Tanpa klaim kesehatan.
- Tulis hanya kata yang dibacakan: tanpa emoji, hashtag, label, atau kata scene, gambar, video
  ini."""

EXAMPLE = """Contoh bentuk saja (topik lain, jangan disalin):
core: pekerja memukul daging ikan berulang kali supaya menjadi bakso kenyal untuk dijual.
1. Kenapa daging ikan ini dipukul berkali-kali sebelum dimasak?
2. Ini cara membuat bakso ikan yang kenyal tanpa bahan tambahan.
3. Daging ikan lebih dulu dipisahkan dari kulit dan tulangnya agar adonannya halus."""


class Story(BaseModel):
    start: int = Field(description="Nomor scene awal rentang")
    end: int = Field(description="Nomor scene akhir rentang")
    hook: int = Field(description="Nomor scene pembuka, di dalam rentang")
    topic: str = Field(description="Subjek dan prosesnya dalam satu kalimat")


class ScriptDraft(BaseModel):
    core: str = Field(description="Inti video dalam satu kalimat; tidak dibacakan")
    title: str = Field(description="Judul video, maksimal 80 karakter")
    segments: list[str] = Field(description="Narasi berurutan, satu kalimat per gambar")


async def story(
    model: Model, scenes: list[tuple[float, str]], n: int, source: str, topic: str | None
) -> Story:
    """One subject inside footage that may hold several; numbers index `scenes`."""
    listing = "\n".join(f"{i} | {_ts(t)} | {d[:90]}" for i, (t, d) in enumerate(scenes))
    prompt = STORY.format(
        scenes=listing,
        source=source,
        topic=f"Topik dari pengguna: {topic}\n" if topic else "",
        n=n,
        which=", yang sesuai topik pengguna" if topic else " yang paling lengkap",
    )
    agent = Agent(model, output_type=Story, retries=2)
    with ai_errors():
        return (await agent.run(prompt)).output


def role(k: int, n: int) -> str:
    """Story beat of line k (1-based) of n; a fixed challenge line, since asking for a twist
    "somewhere" made models add a line and shift every shot after it."""
    if k == 1:
        return "PEMBUKA"
    if k == n:
        return "PENUTUP"
    if k == 2:
        return "APA & KENAPA"
    if k == n - 1:
        return "HASIL"
    return "TANTANGAN" if n >= 7 and k == round(n * 0.6) else "TAHAP"


async def write(
    model: Model,
    topic: str,
    template: str,
    instructions: str | None,
    shots: list[tuple[float, str]],
    source: str,
    seconds: int,
) -> ScriptDraft:
    """One line per shot (start time, description); shot 1 is the opener."""
    n = len(shots)
    per_line = seconds * WORDS_PER_SEC / max(n, 1)
    style = "\n".join(t for t in (TEMPLATES.get(template, ""), instructions or "") if t)
    lines = []
    for k, (t, desc) in enumerate(shots, 1):
        beat = role(k, n)
        # Only steps show their picture: on the opener it made models narrate shot 1 on line 3
        shown = desc[:160] if beat in ("TAHAP", "TANTANGAN", "HASIL") else "-"
        lines.append(f"{k}. [{_ts(t)}] {shown} -> {beat}")
    prompt = (
        f"Topik: {topic}\n{source}\nGaya:\n{style or 'bebas'}\n\n"
        f"DAFTAR GAMBAR (gambar 1 = pembuka, sisanya urut waktu dari awal sampai akhir proses):\n"
        + "\n".join(lines)
        + f"\n\n{EXAMPLE}\n\nTulis core, judul, dan tepat {n} segmen."
    )
    rules = RULES.format(lo=max(5, round(per_line * 0.8)), hi=round(per_line * 1.2))
    agent = Agent(model, output_type=ScriptDraft, instructions=rules, retries=2)
    with ai_errors():
        return (await agent.run(prompt)).output


def _ts(seconds: float) -> str:
    return f"{int(seconds // 60):02d}:{int(seconds % 60):02d}"
