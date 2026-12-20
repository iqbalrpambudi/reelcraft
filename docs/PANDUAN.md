# Panduan Reelcraft

Reelcraft membuat video pendek vertikal dari footage: cari atau tambah video sumber, AI menulis naskah dan membacakannya, scene dicocokkan dengan narasi, lalu video dirender lengkap dengan subtitle karaoke dan musik. Hasilnya diunduh dan diposting di luar Reelcraft,

Semua berjalan di komputer Anda. Yang keluar ke internet hanya panggilan ke AI (Gemini atau OpenAI-compatible), dan pencarian footage.

## 1. Pasang

macOS atau Linux (Windows: pakai WSL):

```bash
curl -LsSf https://raw.githubusercontent.com/iqbalrpambudi/reelcraft/main/install.sh | sh
```

Installer memasang [uv](https://docs.astral.sh/uv/) dan ffmpeg bila belum ada, lalu Reelcraft dari rilis terbaru, dan menutup dengan `reelcraft doctor`. Tambahkan `-s -- --service` di akhir perintah agar Reelcraft langsung menyala di background dan ikut menyala setiap login.

Versi tertentu: `REELCRAFT_VERSION=v1.0.0` sebelum `sh`. Memperbarui: jalankan perintah yang sama lagi. Menghapus: `reelcraft service uninstall` (bila dipasang) lalu `uv tool uninstall reelcraft`. Data Anda tetap di `~/.reelcraft` sampai folder itu dihapus.

## 2. Jalankan

```bash
reelcraft serve                 # dashboard terbuka di http://127.0.0.1:8765
```

Atau sebagai service di background:

```bash
reelcraft service install       # menyala sekarang dan setiap login
reelcraft service status
reelcraft service stop | start
reelcraft service uninstall
```

Service menyimpan PATH dan folder saat `install` dijalankan; jalankan ulang `install` bila ffmpeg pindah atau Anda memakai `.env` di folder lain.

## 3. Isi API key

Buka **Settings** di dashboard (atau `reelcraft config set <nama>`):

| Setting | Untuk | Dapatkan di |
|---|---|---|
| Gemini API key | naskah, deskripsi scene, suara (TTS) | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |

Klik **Uji koneksi AI** untuk memastikan key dan model bekerja. API key disimpan terenkripsi di database lokal. Model bisa diganti: `provider:model` dengan provider `google`, `openai` untuk layanan OpenAI-compatible (OpenRouter, Ollama, LM Studio lewat *base URL*), atau `claude-code` / `antigravity` untuk CLI yang sudah login di komputer ini.

Satu setting **AI model** dipakai untuk semua tugas: naskah, ide, deskripsi scene, crop. Bila model sering lambat atau tidak menjawab, ganti ke `google:gemini-flash-lite-latest`. Setiap panggilan AI dibatasi 120 detik lalu dicoba ulang beberapa kali.

## 4. Membuat video

Setiap project adalah reel yang dipotong dari footage (ADR 0020).

1. **New project** di halaman **Studio** (nama, topik opsional).
2. **Footage**: di fase Footage, centang klip dari **Media pool** (kandidat hasil kurasi Anda) lalu **Add to footage**; yang sudah ada di project tidak muncul lagi. Video lain bisa ditempel sebagai URL, path file, atau diunggah.
3. **Naskah**: isi *topik*, pilih *template* gaya pembuka (auto, kenapa, proses, fakta, bebas), tambahkan instruksi bila perlu, dan pilih musik latar.
4. Halaman project dibagi lima fase: **Footage → Analysis → Script → Voice & clips → Result**. Tiap fase punya satu baris petunjuk dan satu tombol utama di bar bawah (mis. *Download footage*, *Write script*, *Make preview*, *Render final video*). Tombol itu menjalankan semua step yang belum selesai sampai akhir fase yang dibuka, dan nonaktif selama ada perubahan naskah/urutan klip yang belum disimpan. Pipeline berjalan berurutan dan progresnya tampil live:

| Step | Isi |
|---|---|
| Ambil media | unduh/salin footage, baca metadata |
| Analisis scene | potong per scene + thumbnail |
| Deskripsi AI | model AI mendeskripsikan tiap scene |
| Naskah | AI menulis narasi dari topik dan scene |
| Suara | TTS Gemini + timestamp per kata (faster-whisper) |
| Susun klip | scene dicocokkan dengan kalimat narasi |
| Pratinjau | render cepat setengah ukuran |
| Render | 1080×1920, subtitle karaoke, musik yang mengecil saat narasi |

Klik nama fase di stepper untuk melihat dan mengubah hasilnya: edit naskah, putar suara per kalimat, ubah urutan klip, putar pratinjau. Menu **⋯** berisi *Redo* fase ini (mengulang fase itu dan semua sesudahnya), *Redo everything*, dan *Delete project*.

Musik latar: taruh file audio di `~/.reelcraft/music/<mood>/`, misalnya `~/.reelcraft/music/santai/lagu.mp3`. Setiap folder menjadi satu pilihan mood. Tampilan subtitle, background (smart: crop otomatis ke subjek, blur, cover, atau warna); crop smart per klip bisa dikoreksi di segmen Susun klip (Focus dan Crop), watermark, dan model whisper diatur di Settings.

### QC (kontrol kualitas)

Setelah Naskah, Suara, Susun klip, dan Render, hasilnya dicek otomatis. Catatan tampil di bawah tiap step:

- **penghalang**: step dianggap gagal (mis. naskah kosong, file render rusak).
- **penting / saran**: video tetap jadi; Anda yang memutuskan (hook terlalu panjang, klip terlalu singkat, footage buram, durasi lewat 90 detik, dll.).

Naskah dari AI otomatis dirapikan: label seperti `Narator:` atau `[MUSIK]` dihapus, kalimat yang terlalu panjang dipecah, yang terlalu pendek digabung. Untuk naskah yang Anda tulis sendiri, klik **Perbaiki otomatis** (atau `reelcraft qc <project> --fix`).

## Media pool

Halaman **Media pool** mengumpulkan footage dari Bilibili (kata kunci) dan TikTok (akun). Tambahkan sumber, klik **Search more**, centang video yang cocok lalu tandai **Candidate** atau **Reject**. Video yang sudah ditandai tidak muncul lagi, dan tiap pencarian berikutnya melanjutkan ke hasil yang lebih dalam. Kandidat itulah yang dipilih fase **Footage** di tiap project; langkah Ingest yang mengunduhnya. Video yang ditemukan di tempat lain bisa ditempel di **Add by URL**.

## 5. Hasil video

Fase **Result** menampilkan pratinjau dan video final, tombol **Download video**, serta Approve/kirim balik bila video belum disetujui. Posting dilakukan di luar Reelcraft (ADR 0020).

## 6. Review

Tab **Ready for review** di Studio memuat video yang sudah dirender tapi belum disetujui; project yang gagal ada di tab **Needs action**. Tonton, lalu **Approve** (siap diunduh) atau tulis catatan dan **Make again with this note**. Catatan masuk ke instruksi naskah. Dari CLI: `reelcraft review`, `reelcraft review approve <project>`, `reelcraft review reject <project> "<catatan>"`.

## 7. CLI

Semua yang ada di dashboard juga ada di terminal. Id project boleh ditulis awalannya saja.

```bash
reelcraft project new "Pabrik korek api"
reelcraft project brief 6c75 --topic "Cara korek api dibuat" --template kenapa --music santai
reelcraft media find 6c75 "match factory" --free        # cari footage
reelcraft media find 6c75 "match factory" --add 1 --add 3
reelcraft media add 6c75 ~/Videos/klip.mp4 https://youtu.be/...
reelcraft run 6c75                     # lanjut dari step yang belum selesai
reelcraft run 6c75 --from voice        # ulang dari step tertentu
reelcraft script 6c75                  # edit naskah di $EDITOR
reelcraft qc 6c75 --fix
reelcraft jobs                         # antrean dan riwayat run
reelcraft logs -f --level warning      # log server dan CLI
reelcraft config list | set | unset | check
reelcraft doctor
```

`reelcraft <perintah> --help` menjelaskan semua opsinya.

## 8. Bila ada masalah

- **`reelcraft doctor`** mengecek ffmpeg, folder data, dan dashboard.
- **`reelcraft logs --level warning`** menampilkan step yang gagal, upload yang gagal, dan error lain beserta penyebabnya. Log ada di `~/.reelcraft/logs/`.
- Step gagal: buka step itu di dashboard. Pesan error tampil di sana; perbaiki lalu **Jalankan ulang dari sini**.
- "AI tidak bisa dihubungi" atau sering timeout: layanan AI sedang sibuk. Coba lagi nanti atau ganti ke model lite.
- Upload "terhenti saat mengunggah": server mati di tengah upload. Cek di YouTube/Facebook apakah videonya sudah ada sebelum menekan **Ulangi**, agar tidak dobel.
- Data (database, footage, hasil render) ada di `~/.reelcraft`. Pindahkan dengan `REELCRAFT_DATA_DIR`; port dan alamat dengan `REELCRAFT_PORT` dan `REELCRAFT_HOST`.
