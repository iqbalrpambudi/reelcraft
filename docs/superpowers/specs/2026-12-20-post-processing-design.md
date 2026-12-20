# Desain Post-Processing & Guardrail Timeline

Tanggal: 2026-12-20
Status: Draft untuk ditinjau

## Konteks & Tujuan

Reelcraft memproduksi video short "proses" bergaya `@fantasyy25` / `wise.fantasy` (`docs/PRODUCT.md`). Saat ini sudah ada beberapa fondasi transformatif di pipeline render:

- Audio sumber dibuang (`-an` di `backend/src/reelcraft/media/render.py`) dan diganti narasi TTS + musik instrumental ducked.
- Potongan pendek 2,0–3,5 detik dengan *speed-fit* (`setpts`) di `backend/src/reelcraft/pipeline/matching.py`.
- Smart crop/blur framing, grade warna ringan (`GRADE`), subtitle karaoke ASS, watermark berpindah (`hop`), dan popup subscribe.

Tujuan desain ini adalah menambahkan lapisan **post-processing** dan **guardrail QC timeline** yang:

1. Meningkatkan **nilai transformatif** untuk meminimalisir risiko kebijakan *Reused Content* / monetisasi.
2. Memberikan **visual & timeline polish halus** sambil menjaga estetika bersih `@fantasyy25` (tanpa teks kredit sumber di layar dan tanpa horizontal flip).
3. Membersihkan metadata container sumber dari file hasil render.
4. Menjaga performa preview tetap cepat.

> **Catatan non-tujuan (batasan realistis):** Post-processing bukan tameng hukum terhadap klaim hak cipta manual/DMCA apabila footage dipakai tanpa izin atau di luar batas *fair use*. Fokus desain ini adalah konsistensi kualitas, nilai transformatif, kebersihan metadata, dan guardrail timeline.

---

## Ringkasan Arsitektur

Menggunakan **integrasi langsung di tahap render** dengan satu modul `media/postprocess.py` yang terisolasi dan satu pemeriksaan baru di QC timeline. Tidak ada step pipeline baru dan tidak ada *double-encode* tambahan.

Arah dependensi tetap mematuhi `lint-imports` (`pipeline → ai → storage | media → core`):

- `storage/settings.py`: menyimpan preset `post_process`.
- `media/postprocess.py`: definisi preset, filter Ken Burns, pemilihan transisi deterministik, dan pemilihan grade. Hanya mengimpor stdlib dan `reelcraft.core.errors.ReelcraftError`.
- `media/render.py`: mengaplikasikan motion per klip, `xfade` antar klip (dengan batching), grade/vignette/grain sebelum subtitle, serta `-map_metadata -1`.
- `pipeline/steps/render.py`: membaca setting `post_process` dan meneruskannya ke fungsi `media/render.py`.
- `pipeline/qc/timeline.py`: menambahkan pemeriksaan `contiguous-source`.

---

## 1. Konfigurasi (`backend/src/reelcraft/storage/settings.py`)

Tambahkan satu `Spec` di dalam `_GROUPS["Reel"]`:

| Atribut | Nilai |
|---|---|
| `key` | `"post_process"` |
| `label` | `"Post-processing"` |
| `kind` | `"choice"` |
| `options` | `("off", "subtle", "cinematic")` |
| `section` | `"Post-processing"` |
| `default` | `"subtle"` |
| `help` | `"Preset transformasi visual (motion halus, color look, tekstur, transisi). Preview melewati efek berat agar tetap cepat."` |

Tidak ada perubahan frontend yang diperlukan karena `frontend/src/SettingsPage.tsx` merender setting `kind="choice"` secara dinamis sebagai grup tombol radio. Mengubah setting ini hanya memerlukan rerun step `render`.

---

## 2. Modul `backend/src/reelcraft/media/postprocess.py`

### Dataclass & Tabel Preset

```python
@dataclass(frozen=True)
class Preset:
    name: str
    zoom_delta: float
    grade_filter: str
    transition_duration: float
    transitions: tuple[str, ...]
```

Tabel `PRESETS: dict[str, Preset]` dengan konstanta `OFF`, `SUBTLE`, dan `CINEMATIC`:

| Preset | `zoom_delta` | `transition_duration` | `transitions` | `grade_filter` |
|---|---|---|---|---|
| `off` | `0.0` | `0.0` | `()` | `curves=preset=medium_contrast,eq=saturation=1.1,unsharp=5:5:0.5:5:5:0` (sama persis dengan `GRADE` saat ini) |
| `subtle` | `0.04` | `0.18` | `("fade",)` | `curves=preset=medium_contrast,eq=saturation=1.12:contrast=1.03,colorbalance=rs=0.02:bs=-0.02,unsharp=5:5:0.5:5:5:0,vignette=PI/6,noise=alls=3:allf=t+u` |
| `cinematic` | `0.06` | `0.22` | `("fade", "fadeblack", "smoothleft")` | `curves=preset=medium_contrast,eq=saturation=1.16:contrast=1.06,colorbalance=rs=0.03:bm=0.01:bs=-0.03,unsharp=5:5:0.5:5:5:0,vignette=PI/5,noise=alls=5:allf=t+u` |

### Antarmuka Publik

1. `get(name: str) -> Preset`
   - Mengembalikan `PRESETS[name]`.
   - Melempar `ReelcraftError` dengan daftar pilihan valid (`off, subtle, cinematic`) jika `name` tidak dikenal.

2. `motion_filter(preset: Preset, seed: str, clip_index: int, frames: int, width: int, height: int, fps: int) -> str | None`
   - Mengembalikan `None` jika `preset.zoom_delta <= 0`.
   - Memilih 1 dari 4 mode gerak secara deterministik dari `hashlib.sha1(f"{seed}:{clip_index}".encode())`:
     - `zoom_in`: zoom `1.00 → 1 + zoom_delta`, posisi tengah.
     - `zoom_out`: zoom `1 + zoom_delta → 1.00`, posisi tengah.
     - `pan_left`: zoom tetap `1 + zoom_delta`, pan horizontal dari kanan ke kiri, vertikal tengah.
     - `pan_right`: zoom tetap `1 + zoom_delta`, pan horizontal dari kiri ke kanan, vertikal tengah.
   - Jika `clip_index > 0`, pemilihan dilakukan secara berurutan dari `0..clip_index`: jika mode mentah untuk indeks `k` sama dengan mode *terpilih* pada `k - 1`, indeks mode digeser `+1 (mod 4)` sehingga dua klip bersebelahan tidak pernah memakai arah gerak identik.
   - Diimplementasikan dengan supersampling `1.5x` (dibulatkan ke kelipatan 2) sebelum `zoompan` agar gerak halus tanpa *1px integer jitter*, dengan `d=1` agar gerak asli video tetap berjalan:
     - `scale={sw}:{sh}` (dengan `sw = round(width * 1.5 / 2) * 2`, `sh = round(height * 1.5 / 2) * 2`)
     - `zoompan=z='{z}':x='{x}':y='{y}':d=1:s={width}x{height}:fps={fps}`
     - Progres `p = min(on/{max(frames - 1, 1)},1)`.
     - Ekspresi `z/x/y`:
       - `zoom_in`: `z = 1+{d}*{p}`, `x = iw/2-(iw/zoom/2)`, `y = ih/2-(ih/zoom/2)`
       - `zoom_out`: `z = 1+{d}*(1-{p})`, `x = iw/2-(iw/zoom/2)`, `y = ih/2-(ih/zoom/2)`
       - `pan_left`: `z = {1+d:.4f}`, `x = (iw-iw/zoom)*(1-{p})`, `y = ih/2-(ih/zoom/2)`
       - `pan_right`: `z = {1+d:.4f}`, `x = (iw-iw/zoom)*{p}`, `y = ih/2-(ih/zoom/2)`

3. `transition_name(preset: Preset, seed: str, cut_index: int) -> str | None`
   - Mengembalikan `None` jika `preset.transitions` kosong.
   - Memilih nama transisi secara deterministik dari `hashlib.sha1(f"{seed}:cut:{cut_index}".encode())`.
   - Jika `len(preset.transitions) > 1` dan `cut_index > 0`, pemilihan dilakukan secara berurutan dari `0..cut_index`: jika transisi mentah untuk potongan `k` sama dengan transisi *terpilih* pada `k - 1`, indeks digeser `+1 (mod len)`.

4. `finish_grade(preset: Preset, preview: bool) -> str`
   - Mengembalikan `OFF.grade_filter` saat `preview=True` (melewati vignette, colorbalance, dan noise/grain agar preview cepat).
   - Mengembalikan `preset.grade_filter` saat `preview=False`.

---

## 3. Integrasi Render (`media/render.py` & `pipeline/steps/render.py`)

### `render.clip(...)`

Tambahkan dua parameter opsional dengan default backward-compatible:

```python
motion: str | None = None
extra_tail: float = 0.0
```

- Durasi output klip: `out_duration = slot + extra_tail`.
- Rasio kecepatan `setpts` tetap `slot / length` sehingga kecepatan gerak video tidak berubah saat handle `extra_tail` ditambahkan.
- Input `ffmpeg` membaca `-t {length + extra_tail * (length / slot) + 0.3:.4f}` dan filter `trim` menggunakan `duration={length + extra_tail * (length / slot):.4f}`; jika footage sumber habis sebelum `out_duration`, `tpad=stop_mode=clone:stop_duration={out_duration:.3f}` menahan frame terakhir dengan rapi.
- Output `-t` disetel ke `{out_duration:.4f}`.
- Filter `motion` (jika tidak `None`) ditempatkan di akhir rantai video setelah frame sudah berukuran `WIDTH × HEIGHT` (berlaku seragam untuk mode `smart`, `blur`, `cover`, dan warna solid `#RRGGBB`, tanpa pinggiran hitam).

### `render.join(...)`

Fungsi baru (mempertahankan `render.concat` tetap utuh):

```python
BATCH_SIZE = 10

def join(
    chunks: list[Path],
    slots: list[float],
    dest: Path,
    preset: Preset,
    seed: str,
    preview: bool = False,
) -> None
```

- **Kondisi fallback ke `concat(chunks, dest)`**:
  - `preview=True`, atau
  - `preset.transition_duration <= 0`, atau
  - `len(chunks) < 2`, atau
  - ada `slot <= preset.transition_duration * 2`.
- **Matematika durasi (tanpa drift terhadap narasi/subtitle)**:
  - Misalkan `d = preset.transition_duration`.
  - Klip `0..N-2` dirender sepanjang `slots[i] + d`; klip terakhir `N-1` sepanjang `slots[N-1]`.
  - Pada rantai `xfade`, tiap transisi ke-`k` (`0..N-2`) memakai `duration=d` dan `offset = sum(slots[0..k])`.
  - Durasi total keluaran tepat `sum(slots) == timeline["duration"]`.
- **Batching untuk efisiensi memori**:
  - Jika `len(chunks) > BATCH_SIZE`, gabungkan per batch maksimal 10 klip terlebih dahulu.
  - Untuk batch selain batch terakhir, klip terakhir di dalam batch sudah memiliki `extra_tail = d` sehingga keluaran batch intermediate memiliki durasi tepat `sum(batch_slots) + d`.
  - Batch yang hanya berisi 1 klip memakai langsung file chunk-nya tanpa re-encode.
  - Tahap akhir menjalankan `xfade` antar file batch memakai `slots = [sum(batch_slots) for each batch]`.
  - Encoding file batch intermediate memakai `-c:v libx264 -preset ultrafast -crf 18 -pix_fmt yuv420p` (selaras dengan encoding per-klip).

### `render.finish(...)`

- Tambahkan parameter opsional `post: Preset = postprocess.OFF` (menjaga kompatibilitas pemanggil langsung dan test `test_watermark_hops_between_spots`).
- Ganti `GRADE` hardcoded dengan `postprocess.finish_grade(post, preview)`. Filter grading/vignette/grain dieksekusi **sebelum** `ass=subs.ass`, watermark, dan popup subscribe sehingga teks tetap tajam.
- Tambahkan `"-map_metadata", "-1"` pada perintah `ffmpeg` akhir agar tag metadata dari container sumber tidak terbawa ke `render.mp4`.

### `pipeline/steps/render.py`

1. Membaca `post_name = settings.get(s, "post_process") or "subtle"` lalu `post = postprocess.get(post_name)`.
2. Menghitung `slots = [c["end"] - c["start"] for c in clips]`.
3. Menghitung `use_xfade = not preview and post.transition_duration > 0 and len(clips) >= 2 and all(slot > post.transition_duration * 2 for slot in slots)`.
4. Pada loop per klip:
   - `extra_tail = post.transition_duration if (use_xfade and i < len(clips) - 1) else 0.0`
   - `frames = max(1, round((slots[i] + extra_tail) * render.FPS))`
   - `motion = None if preview else postprocess.motion_filter(post, ctx.project_id, i, frames, WIDTH, HEIGHT, render.FPS)`
   - Memanggil `render.clip(..., motion=motion, extra_tail=extra_tail)`.
5. Mengganti `render.concat(chunks, work / "video.mp4")` dengan `render.join(chunks, slots, work / "video.mp4", post, ctx.project_id, preview=preview)`.
6. Meneruskan `post=post` ke `render.finish(...)`.

---

## 4. Guardrail QC Timeline (`backend/src/reelcraft/pipeline/qc/timeline.py`)

Tambahkan konstanta:

- `MAX_CONTIGUOUS_SOURCE = 5.5` (detik)
- `CONTIGUOUS_GAP = 0.5` (detik)

Logika pemeriksaan `contiguous-source` (severity `"minor"`):

1. Iterasi klip berurutan pada `timeline["clips"]`.
2. Dua klip bersebelahan `a` dan `b` dianggap melanjutkan sumber yang sama jika:
   - `a["media_id"] == b["media_id"]`, dan
   - `0.0 <= b["source_start"] - a["source_end"] <= CONTIGUOUS_GAP`.
3. Selama berlanjut, perpanjang rentang `run_source_end = b["source_end"]`.
4. Ketika rangkaian berhenti (dan di akhir loop), hitung `span = run_source_end - run_source_start`.
   - Pemeriksaan ini juga menangkap satu klip tunggal yang diperpanjang (mis. oleh `_extend()`) melebihi `5.5` detik.
5. Jika `span > MAX_CONTIGUOUS_SOURCE`, tambahkan issue:
   - Jika 1 klip (`start_clip == end_clip`): `Issue("contiguous-source", "minor", f"Klip {start_clip} memutar {span:.1f}s berurutan dari sumber yang sama (maks {MAX_CONTIGUOUS_SOURCE:.1f}s).", clip=start_clip - 1)`
   - Jika lebih dari 1 klip: `Issue("contiguous-source", "minor", f"Klip {start_clip}-{end_clip} memutar {span:.1f}s berurutan dari sumber yang sama (maks {MAX_CONTIGUOUS_SOURCE:.1f}s).", clip=start_clip - 1)`

`pipeline/matching.py` sengaja **tidak** diubah agar alur cerita kronologis video proses tetap terjaga; QC yang memberi sinyal pada pemilik di halaman Review jika ada segmen kontinu terlalu panjang.

---

## 5. Edge Cases & Penanganan Error

| Kondisi | Perilaku |
|---|---|
| Nilai setting `post_process` tidak valid | `postprocess.get()` melempar `ReelcraftError` dengan daftar pilihan `off, subtle, cinematic`. |
| Jumlah klip `< 2` atau ada klip `<= 2 * transition_duration` | `render.join()` otomatis fallback ke `render.concat()` tanpa `xfade`. |
| Footage sumber mendekati akhir saat `extra_tail` ditambahkan | `tpad=stop_mode=clone` menahan frame terakhir sehingga durasi tetap tepat tanpa error atau drift. |
| Video panjang dengan `> 10` klip | `render.join()` memproses `xfade` per batch (maks 10 klip/batch) lalu menggabungkan hasil batch untuk menjaga penggunaan memori decoder FFmpeg. |
| Render `preview=True` | Melewati Ken Burns motion, `xfade`, vignette, colorbalance, dan grain; tetap menghasilkan `540×960` dengan durasi presisi dan metadata bersih. |
| Pemanggil langsung `render.clip` / `render.finish` (termasuk test lama) | Default `motion=None`, `extra_tail=0.0`, dan `post=postprocess.OFF` menjaga perilaku lama tetap deterministik. |

---

## 6. Rencana Pengujian & Verifikasi

### Unit Test `backend/tests/test_postprocess.py`

- Lookup `get("off")`, `get("subtle")`, `get("cinematic")` dan error `ReelcraftError` untuk nama preset tidak valid.
- `motion_filter()` mengembalikan `None` untuk `off`, deterministik untuk `(seed, clip_index)` yang sama, dan dua klip bersebelahan (`clip_index`, `clip_index + 1`) tidak pernah menghasilkan mode gerak yang sama.
- `transition_name()` mengembalikan `None` untuk `off`, deterministik, dan tidak mengulang transisi berturut-turut untuk `cinematic`.
- `finish_grade()` mengembalikan grade dasar (`OFF.grade_filter`) saat `preview=True` dan grade preset saat `preview=False`.

### Test Render `backend/tests/test_render.py`

- Render multi-klip (3 klip) dengan preset `subtle` dan `cinematic`:
  - Resolusi tepat `1080×1920`.
  - Durasi total `== sum(slots)` (toleransi `abs=0.15s`).
  - `ffprobe -show_format` memverifikasi tidak ada metadata sumber (seperti `title`, `artist`, `comment`) yang terbawa.
- Render `preview=True` dengan preset `subtle`: resolusi `540×960` dan durasi presisi.
- Test pipeline penuh (`test_pipeline_renders_a_vertical_video_with_the_narration`) tetap lulus dengan default `subtle`.

### Test QC `backend/tests/test_qc.py`

- Klip berurutan nyambung dari `media_id` sama dengan total rentang sumber `> 5.5s` memicu `contiguous-source`.
- Satu klip tunggal dengan rentang sumber `> 5.5s` memicu `contiguous-source`.
- Klip dari `media_id` sama tetapi melompat `> 0.5s` tidak memicu `contiguous-source`.
- Klip berurutan dari `media_id` berbeda tidak memicu `contiguous-source`.

### Verifikasi Akhir

- `make lint` (termasuk `ruff`, `lint-imports`, cek migrasi, dan type web vs API).
- `make test` lulus seluruhnya.
