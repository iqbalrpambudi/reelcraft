"""Narration in two small jobs, as in cliper-pro: the model names one story inside the footage,
code picks the shots, then the model writes one spoken line per shot in a fixed role."""

from pydantic import BaseModel, Field
from pydantic_ai import Agent
from pydantic_ai.models import Model

from reelcraft.ai.models import ai_errors

# Narration styles from cliper-pro: only a short note, mostly what the opener looks like; the
# story structure and rules below are shared, so every style keeps one format
TEMPLATES: dict[str, str] = {
    "auto": "Narator explainer yang tenang dan jelas, seperti channel fakta unik yang menjelaskan "
    "proses sampai tuntas.\nPilih sendiri SATU pembuka yang paling cocok dengan isi gambar:\n"
    "- 'Kenapa ... begitu ...?' kalau hasil akhirnya unik atau sangat disukai orang;\n"
    "- 'Alih-alih ..., mereka justru ...' kalau caranya berbeda dari kebiasaan;\n"
    "- 'Ini adalah cara ...' kalau prosesnya sendiri yang paling menarik.\n"
    "Fokus pada satu bahan atau satu cara yang paling menarik di video, lalu jelaskan sampai "
    "pembukanya terjawab.",
    "kenapa": "Narator dokumenter yang tenang dan jelas.\nPembuka: pertanyaan 'Kenapa ...?' "
    "tentang hal paling aneh di seluruh proses, sebaiknya dengan 'padahal ...' yang membuatnya "
    "terdengar janggal.\nJawaban lengkapnya baru terasa di baris terakhir.",
    "proses": "Narator dokumenter yang tenang dan jelas.\nPembuka: kalimat 'Ini adalah cara ...' "
    "atau 'Ini adalah akhir dari perjalanan ...' yang langsung memberi tahu apa yang akan "
    "ditonton.\nAkhiri dengan ke mana hasilnya pergi atau kenapa hasilnya bernilai.",
    "fakta": "Narator dokumenter yang yakin dan lugas.\nPembuka: pernyataan yang terdengar "
    "bertentangan, pola 'Untuk ..., mereka justru ...' atau 'Salah satu ... ternyata ...'.\n"
    "Baris berikutnya menjelaskan kenapa cara itu masuk akal, lalu ikuti prosesnya.",
    "bebas": "",  # instructions of the project are the whole style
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

RULES = """FORMAT: video short explainer tentang SATU proses, sekitar {seconds} detik. Satu
narator menceritakan satu cerita utuh: apa yang dikerjakan, untuk apa, bagaimana caranya, dan
hasil akhirnya.

CARA MENULIS: isi `core` dengan satu kalimat: apa yang dikerjakan di video, tujuannya, dan hasil
akhirnya (tidak dibacakan). Lalu `lines`: tepat {n} kalimat, kalimat ke-k untuk GAMBAR ke-k.

PERAN BARIS (tertulis di ujung tiap gambar):
- PEMBUKA: sesuai GAYA, tentang hal paling unik dari judul atau seluruh proses, bukan isi satu
  gambar. Satu pertanyaan atau pernyataan yang membuat penasaran; inilah kalimat pertama yang
  didengar, jadi berdiri sendiri dan menyebut subjeknya.
- APA & KENAPA: sebut nama benda atau kegiatannya dan alasan kenapa ini dilakukan.
- TAHAP: tahap yang terjadi di gambar itu + alasannya (agar, supaya, karena, sehingga).
  Sambungkan dengan kata seperti setelah itu, lalu, sebelum, sekaligus, bedanya, artinya, tapi
  jangan di setiap baris.
- TANTANGAN: "Namun, ..." masalah atau risiko di tahap gambar itu, lalu cara mereka mengatasinya.
- HASIL: hasil dari prosesnya.
- PENUTUP: menjawab pembuka. Rangkum caranya dalam satu kalimat (misalnya tiga bagian: A untuk
  ..., B untuk ..., dan C untuk ...) atau beri julukan yang mudah diingat.

ATURAN:
1. Kalimat ke-k diucapkan saat GAMBAR ke-k tampil dan menjalankan PERAN gambar ke-k. Tepat {n}
   kalimat: jangan menambah, menggabung, atau menggeser. Ceritakan sebagai lanjutan cerita,
   jangan mendeskripsikan gambarnya (cuaca, warna, sudut kamera seperti 'dari udara').
2. Satu baris = satu kalimat, {lo}-{hi} kata.
3. Bahasa Indonesia lisan yang rapi dan konsisten, sudut pandang orang ketiga (mereka, petani,
   pekerja). Nada informatif. Jangan campur slang (gak, nggak, bikin, bener-bener).
4. Jelaskan, jangan memuji: tiap baris menjawab bagaimana alat atau langkah itu bekerja dan
   kenapa. Hindari kata lebay (monster, gila, mustahil, canggih, dalam sekejap, tanpa sisa).
5. Sebut nama bahan dan alat seperti di daftar gambar. Alasan boleh dari pengetahuan umum yang
   pasti benar, tapi jangan mengarang angka pasti (ton, kilogram, detik, menit), tempat, nama
   orang, atau nama hidangan yang tidak disebut sumber. Tanpa klaim kesehatan.
6. Hanya kata yang diucapkan narator: tanpa judul, tanda kurung, emoji, ajakan subscribe,
   pertanyaan ke penonton (menurut kalian...), atau kata 'scene', 'kamera', 'gambar', 'video
   ini', 'di layar'."""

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
    """No title on purpose: asked for one, models spent their best hook on it, unspoken."""

    core: str = Field(description="Inti video dalam satu kalimat; tidak dibacakan")
    lines: list[str] = Field(description="Kalimat yang dibacakan, satu per gambar, berurutan")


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
    # A style no longer offered (cerita, listicle, edukasi) falls back to auto
    preset = TEMPLATES.get(template, TEMPLATES["auto"])
    style = "\n".join(t for t in (preset, instructions or "") if t)
    lines = []
    for k, (t, desc) in enumerate(shots, 1):
        beat = role(k, n)
        # Only steps show their picture: on the opener it made models narrate shot 1 on line 3
        shown = desc[:160] if beat in ("TAHAP", "TANTANGAN", "HASIL") else "-"
        lines.append(f"{k}. [{_ts(t)}] {shown} -> {beat}")
    prompt = (
        f"Topik: {topic}\n{source}\n"
        f"DAFTAR GAMBAR (gambar 1 = pembuka paling menarik, sisanya urut waktu dari awal sampai "
        f"akhir proses):\n" + "\n".join(lines) + f"\n\n{EXAMPLE}\n\nTulis core lalu {n} kalimat."
    )
    rules = RULES.format(
        seconds=seconds, n=n, lo=max(5, round(per_line * 0.8)), hi=round(per_line * 1.2)
    )
    agent = Agent(
        model,
        output_type=ScriptDraft,
        instructions=f"GAYA:\n{style}\n\n{rules}" if style else rules,
        retries=2,
    )
    with ai_errors():
        return (await agent.run(prompt)).output


def _ts(seconds: float) -> str:
    return f"{int(seconds // 60):02d}:{int(seconds % 60):02d}"
