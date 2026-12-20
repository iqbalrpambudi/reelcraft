# 0012. Satu model AI untuk reel dan explainer

Tanggal: 2026-11-22. Status: digantikan ADR 0023. Menggantikan sebagian ADR 0008 (poin 3, model storyboard)
dan ADR 0010 (poin 1, satu model per tugas).

## Konteks

PRODUCT.md menetapkan reel dan explainer sebagai dua metode produksi dengan satu konfigurasi.
Sebelumnya ada tiga setting model: `text_model` (naskah, ide), `vision_model` (deskripsi scene,
crop), dan `explainer_model` (storyboard, selalu Claude Code). Akibatnya hasil satu channel
bergantung pada tiga model yang bisa berbeda, dan storyboard tidak bisa memakai Antigravity
walaupun itu provider yang dipilih.

## Keputusan

1. **Satu setting `ai_model`** (`provider:model`) untuk semua tugas: naskah, ide, deskripsi scene,
   crop, dan storyboard. `configured_model()` di `ai/models.py` menggantikan `model_for(task)`.
   Migrasi data: nilai `text_model` yang tersimpan menjadi `ai_model`; `vision_model` dan
   `explainer_model` dihapus. Env `REELCRAFT_AI_MODEL`.
2. **Storyboard mengikuti provider**: `ai/agent.py` membangun perintah agent untuk Claude Code
   atau Antigravity, dan membaca stream event keduanya. Provider API (`google`, `openai`) tidak
   bisa menulis file, jadi storyboard menolak dengan pesan yang menyebut pilihannya.
   - Claude Code: allow-list seperti sebelumnya (`Edit/Write` di folder project, `Bash(pnpm
     <cmd> <slug>:*)`).
   - Antigravity: diuji 2026-11-22. Mode headless menolak semua yang tidak diizinkan, dan satu
     penolakan mengakhiri run. Aturan `command(<prefix>)` mencocokkan prefix. Tulis file di
     workspace (cwd) selalu boleh, jadi semua yang ada di samping folder project ditolak dengan
     `write_file(<path>)` di `permissions.deny`. Akses di luar workspace ditutup
     (`allowNonWorkspaceAccess: false`), terminal memakai `--sandbox`. Pencarian web tidak butuh
     izin. Penolakan dilaporkan sebagai kegagalan step.
   - Untuk keduanya, pemeriksaan `git ls-files` sesudah run (ADR 0010) tetap menjadi pengaman
     terakhir.
3. **Kredit ElevenLabs tidak bisa terpakai**: setiap perintah engine dijalankan dengan
   `ELEVENLABS_API_KEY` kosong. `.env` engine tidak menimpa variabel yang sudah ada, jadi
   `pnpm tts/sfx` gagal siapa pun yang menjalankannya. Daftar `--disallowedTools` untuk perintah
   berbayar dihapus.
4. **Settings dikelompokkan per fungsi**: AI, Voice & subtitles, Branding, Publishing, Channel
   (Autopilot), lalu yang melekat pada metodenya saja: Reel (background, key footage) dan
   Explainer (lokasi engine).
5. Modul explainer dipecah seperti pipeline reel: `pipeline/steps/explainer/` berisi `engine`
   (lokasi, file, menjalankan perintah) dan satu modul per step.

## Akibat

- Satu model melayani tugas berat dan ringan. Deskripsi scene lewat CLI lebih lambat (10–20 s per
  request) daripada model flash-lite yang sebelumnya bisa dipilih khusus vision.
- Dengan `ai_model` API (Gemini/OpenAI), reel tetap jalan tetapi explainer tidak, sampai model
  diganti ke `claude-code:*` atau `antigravity:*`.
- Model storyboard sekarang sama dengan model naskah. Pengguna yang sebelumnya memakai `opus`
  khusus storyboard dan `sonnet` untuk teks kini mendapat `sonnet` untuk keduanya, sampai
  `ai_model` diganti.
