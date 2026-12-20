"""Narration in two small jobs: the model names one story inside the footage, code picks the
shots, then the model writes one sentence per picked shot in a fixed role. A sentence runs on
over the cuts after its shot; the edit slots shots by speech timing."""

from pydantic import BaseModel, Field
from pydantic_ai import Agent
from pydantic_ai.models import Model

from reelcraft.ai.models import ai_errors

# Narration styles: only a short note, mostly what the opener looks like; the story structure and
# rules below are shared, so every style keeps one format (measured on @fantasyy25 Shorts, ADR 0025)
TEMPLATES: dict[str, str] = {
    "auto": "Narator fakta unik yang tenang, bercerita seolah kejadiannya sedang berlangsung.\n"
    "Pilih sendiri SATU pembuka yang paling cocok dengan isi gambar:\n"
    "- 'Banyak yang mengira ..., padahal sebenarnya ...' kalau ada salah kaprah;\n"
    "- 'Kenapa ...?' tentang hal paling janggal, kalau hasilnya unik;\n"
    "- menyebut yang terlihat lalu dibelokkan: 'Mereka sedang ... Mungkin kamu bertanya-tanya, "
    "di mana ...?'.\n"
    "Fokus pada satu benda atau satu cara, lalu jawab pembukanya.",
    "kenapa": "Narator fakta unik yang tenang.\nPembuka: pertanyaan 'Kenapa ...?' tentang hal "
    "paling janggal di seluruh proses, sebaiknya dengan 'padahal ...' atau 'bahkan ...' yang "
    "membuatnya terdengar aneh.\nJawaban lengkapnya baru terasa di kalimat terakhir.",
    "proses": "Narator fakta unik yang tenang.\nPembuka: sebut yang sedang dikerjakan, lalu "
    "'Ini adalah cara ...' atau 'Ini adalah akhir dari perjalanan ...' yang memberi tahu apa yang "
    "akan ditonton.\nAkhiri dengan ke mana hasilnya pergi atau kenapa hasilnya bernilai.",
    "fakta": "Narator fakta unik yang yakin dan lugas.\nPembuka: pernyataan yang terdengar "
    "bertentangan, pola 'Untuk ..., mereka justru ...' atau 'Salah satu ... ternyata ...'.\n"
    "Kalimat berikutnya menjelaskan kenapa cara itu masuk akal.",
    "bebas": "",  # instructions of the project are the whole style
}

WORDS_PER_SEC = 2.5

STORY = """Ini daftar scene dari video sumber (nomor | waktu (durasi) | isi).
{scenes}

{source}{topic}
Pilih SATU rentang scene berurutan yang menceritakan satu subjek atau satu proses dari awal sampai
hasilnya, minimal {n} scene. Kalau video memuat beberapa subjek (mis. panen kubis lalu panen apel),
pilih satu saja{which}. Rentang mencakup seluruh proses subjek itu, dari persiapan sampai hasil;
jangan memotongnya di tengah. Lewati pembuka yang tidak membahas subjek itu.
hook: nomor scene di dalam rentang itu yang paling memikat untuk detik pertama, biasanya hasil akhir
atau momen puncaknya (utamakan yang durasinya >= 1.5s bila tersedia).
anchors: tepat {anchors_n} nomor scene BERURUTAN (menaik) di dalam rentang [start..end], berbeda
dengan hook, yang masing-masing paling mewakili satu tahap berbeda dari awal sampai akhir proses;
sisakan minimal 2-3 scene setelah anchor terakhir sebelum `end` untuk penutup; hindari scene buram,
kosong, atau branding.
topic: subjek dan prosesnya dalam satu kalimat, hanya dari yang terlihat dan dari judul atau
deskripsi sumber."""

RULES = """FORMAT: video short "proses" sekitar {seconds} detik, footage nyata dan satu narator.
Narasi bukan teks pengganti gambar: narator bercerita kenapa benda atau cara ini ada, seolah
kejadiannya sedang berlangsung di depan penonton, dan gambar menjadi buktinya.

CARA MENULIS: isi `core` dengan satu kalimat inti: apa yang dikerjakan dan kenapa (tidak
dibacakan). Lalu `lines`: tepat {n} kalimat. Kalimat ke-k mulai dibacakan di GAMBAR ke-k dan boleh
terus berjalan melewati beberapa potongan sesudahnya.

PERAN BARIS (tertulis di ujung tiap gambar):
- HOOK: kalimat pertama yang didengar, berdiri sendiri dan menyebut subjeknya. Salah kaprah
  ("Banyak yang mengira ..., padahal ..."), pertanyaan janggal, atau yang terlihat lalu dibelokkan.
- JAWABAN: sebut benda atau cara yang sebenarnya dalam satu kalimat ("Ini adalah ...").
- LATAR: kenapa ini diperlukan: masalah yang dihadapi, dari pengetahuan umum yang pasti benar.
- CARA: bagaimana masalah itu diatasi, satu tahap per kalimat, dengan sebab (agar, supaya, karena,
  sehingga). Sambungkan dengan lalu, setelah itu, sebelum, bahkan, tapi jangan di setiap kalimat.
- PENUTUP: taruhan atau manfaat akhir yang membuat ceritanya terasa selesai.

ATURAN:
1. Tepat {n} kalimat, urut sesuai peran: jangan menambah, menggabung, atau menggeser.
2. Ceritakan sebagai kebiasaan ("mereka menggali", "petani sengaja menanam"), bukan tontonan
   ("terlihat seorang pria menggali"). Jangan mendeskripsikan gambar (cuaca, warna, sudut kamera).
   Hanya HOOK yang boleh menyebut yang terlihat, dan harus langsung dibelokkan.
3. Satu kalimat utuh {lo}-{hi} kata, boleh memakai koma dan kata sambung. Jangan dipotong jadi
   kalimat pendek-pendek: narator bicara tenang, bukan memberi aba-aba. Khusus HOOK, jaga tetap
   padat (maksimal 22 kata).
4. Bahasa Indonesia lisan yang rapi, sudut pandang orang ketiga (mereka, petani, warga). Kata
   'kamu' boleh satu kali, hanya di HOOK. Jangan campur slang (gak, nggak, bikin, bener-bener).
5. Jelaskan, jangan memuji. Hindari kata lebay (monster, gila, mustahil, canggih, dalam sekejap).
6. Alasan dan latar boleh dari pengetahuan umum yang pasti benar (sifat bahan, cara kerja), tapi
   jangan mengarang angka pasti (ton, kilogram, detik, menit), tempat, nama orang, merek, atau
   nama hidangan yang tidak ada di sumber atau gambar. Lebih baik bicara umum ("banyak warga",
   "beberapa menit") daripada spesifik yang tidak terbukti. Tanpa klaim kesehatan.
7. Hanya kata yang diucapkan narator: tanpa judul, tanda kurung, emoji, ajakan subscribe,
   pertanyaan ke penonton (menurut kalian...), atau kata 'scene', 'kamera', 'gambar', 'video
   ini', 'di layar'."""

EXAMPLE = """Contoh bentuk saja (topik lain, jangan disalin):
core: petani menaungi kebun teh dengan kain sebelum panen supaya daunnya lebih manis untuk bubuk.
1. Banyak yang mengira kebun teh ini ditutup kain hitam untuk melindunginya dari panas, \
padahal alasannya justru sebaliknya.
2. Ini adalah cara petani Jepang membuat teh untuk bubuk matcha.
3. Daun teh yang terkena matahari penuh terasa sepat, sedangkan daun yang kekurangan cahaya \
menyimpan lebih banyak klorofil dan rasa manis alami.
4. Karena itu beberapa minggu sebelum panen, petani memasang kain penaung di atas barisan \
tanaman, lalu membiarkan pucuk mudanya tumbuh di bawahnya.
5. Hanya pucuk paling muda yang dipetik, kemudian dikukus dan dikeringkan sebelum digiling \
sampai halus.
6. Hasilnya bubuk hijau pekat dengan rasa yang lembut, dan itulah alasan kebun ini rela \
digelapkan."""


class Story(BaseModel):
    start: int = Field(description="Nomor scene awal rentang")
    end: int = Field(description="Nomor scene akhir rentang")
    hook: int = Field(description="Nomor scene pembuka, di dalam rentang")
    anchors: list[int] = Field(
        default_factory=list,
        description="Tepat N-1 nomor scene berurutan dari start ke end yang paling mewakili tiap "
        "tahap proses (selain hook), hindari scene buram/kosong",
    )
    topic: str = Field(description="Subjek dan prosesnya dalam satu kalimat")


class ScriptDraft(BaseModel):
    """No title on purpose: asked for one, models spent their best hook on it, unspoken."""

    core: str = Field(description="Inti video dalam satu kalimat; tidak dibacakan")
    lines: list[str] = Field(description="Kalimat yang dibacakan, satu per gambar, berurutan")


async def story(
    model: Model,
    scenes: list[tuple[float, str]],
    n: int,
    source: str,
    topic: str | None,
    durations: list[float] | None = None,
    lines: int = 7,
) -> Story:
    """One subject inside footage that may hold several; numbers index `scenes`."""
    rows = []
    for i, (t, d) in enumerate(scenes):
        dur_label = f" ({durations[i]:.1f}s)" if durations and i < len(durations) else ""
        rows.append(f"{i} | {_ts(t)}{dur_label} | {d[:160]}")
    listing = "\n".join(rows)
    prompt = STORY.format(
        scenes=listing,
        source=source,
        topic=f"Topik dari pengguna: {topic}\n" if topic else "",
        n=n,
        anchors_n=max(lines - 1, 1),
        which=", yang sesuai topik pengguna" if topic else " yang paling lengkap",
    )
    agent = Agent(model, output_type=Story, retries=2)
    with ai_errors():
        return (await agent.run(prompt)).output


def role(k: int, n: int) -> str:
    """Story beat of sentence k (1-based) of n: hook, answer, background, how, closing."""
    if k == 1:
        return "HOOK"
    if k == n:
        return "PENUTUP"
    return {2: "JAWABAN", 3: "LATAR"}.get(k, "CARA")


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
        lines.append(f"{k}. [{_ts(t)}] {desc[:220]} -> {role(k, n)}")
    prompt = (
        f"Topik: {topic}\n{source}\n"
        f"DAFTAR GAMBAR (gambar 1 = hook paling menarik, sisanya urut waktu dari awal sampai "
        f"akhir proses; satu kalimat dimulai di tiap gambar):\n"
        + "\n".join(lines)
        + f"\n\n{EXAMPLE}\n\nTulis core lalu {n} kalimat."
    )
    rules = RULES.format(
        seconds=seconds, n=n, lo=max(5, round(per_line * 0.8)), hi=round(per_line * 1.3)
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
