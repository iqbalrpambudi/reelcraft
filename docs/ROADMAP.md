# Roadmap

Milestone sampai 1.0. Rilis ditahan sampai 1.0 (lihat CONTRIBUTING, "Fase awal"); versi di sini adalah nama milestone, bukan tag. Centang tugas di commit yang menyelesaikannya.

Pipeline reel: **Ingest → Analyze → Tag → Script → Voice → Edit → Preview → Render**; explainer: **Storyboard → Stills → Voice → Render**. Tujuan dan ruang lingkup: [PRODUCT.md](PRODUCT.md).

## v0.1 Skeleton ✅
- [x] uv + hatch, Typer CLI, FastAPI, dashboard Vite + React
- [x] ruff, basedpyright, import-linter, pre-commit, Conventional Commits
- [x] CI dan release-please

## v0.2 Project ✅
- [x] SQLite + SQLAlchemy + Alembic (migrasi otomatis saat start)
- [x] CRUD project: service, API, CLI (`reelcraft project`), web
- [x] Type web di-generate dari OpenAPI; lint cek migrasi & type

## v0.3 Pipeline engine, Ingest, Analyze ✅
- [x] Kontrak step + runner: status per step di DB, jalankan rentang step, step hilir di-reset saat step hulu diulang, cegah run ganda per project, batal kooperatif
- [x] CLI `reelcraft run <project> [--from] [--to]` dan `reelcraft status <project>` dengan progress
- [x] Media: tambah dari file lokal / URL lewat CLI (`reelcraft media`)
- [x] Media dari web: upload file / URL / path lokal
- [x] Step Ingest: salin file atau unduh via yt-dlp (sampai 1080p, solver JS bawaan), probe metadata (ffprobe)
- [x] Step Analyze: deteksi scene (PySceneDetect) + thumbnail per scene
- [x] Job queue untuk run dari web: `step_runs` sebagai antrean, worker di dalam `reelcraft serve` (ADR 0002)
- [x] Progress live ke web via SSE; tombol batal
- [x] Web: routing, halaman detail project dengan stepper segment, daftar media & scene
- [x] `reelcraft doctor`: cek ffmpeg, data dir, versi

## v0.4 Settings & AI ✅
- [x] Settings di DB, secret terenkripsi (Fernet, key di data dir)
- [x] Adapter LLM via pydantic-ai: Gemini & OpenAI-compatible, pilih model per tugas
- [x] Vision tagging scene (step `tag` setelah Analyze), retry 5xx dengan backoff, run ulang hanya untuk scene yang gagal
- [x] Halaman Settings di web, `reelcraft config` di CLI

## v0.5 Script & Voice ✅
- [x] Template narasi (preset + instruksi kustom per project, `reelcraft project brief`)
- [x] Step Script: naskah terstruktur dari LLM berdasarkan topik + scene (`script.md`)
- [x] Edit naskah di web dan CLI (`reelcraft script`, `$EDITOR`)
- [x] Adapter TTS: Gemini
- [x] Step Voice: audio narasi + timestamp per kata (faster-whisper, diselaraskan ke teks naskah)

## v0.6 Edit & Render ✅
- [x] Step Edit: auto-match scene ke segmen narasi (port inti `matching.py`: jendela shot, skor kata + durasi + urutan, heal; tanpa embedding/heatmap)
- [x] Subtitle karaoke ASS (pysubs2) + gaya subtitle (font & warna kata aktif di Settings)
- [x] Library BGM per mood (`<data dir>/music/<mood>/`, pilih per project) + auto-duck
- [x] Step Render: 9:16 via ffmpeg, background fill (blur / cover / warna), watermark
- [x] Step Preview: render setengah resolusi, cepat, sebelum render final
- [x] Web: pratinjau timeline & ubah urutan klip, pengaturan subtitle (halaman Settings)

## v0.7 Dashboard ✅
- [x] Workflow segment lengkap: buka tiap segment, lihat & edit artifact, "jalankan ulang dari sini"
- [x] Player video/audio untuk hasil tiap step
- [x] Indikator antrean global dan riwayat job (halaman Jobs, `reelcraft jobs`)

## v0.8 Discovery ✅
- [x] Pencarian footage multi-sumber: YouTube, Pexels, Pixabay, Archive.org (`reelcraft media find`)
- [x] Filter (durasi, lisensi, sudah diimpor) dan impor multi-klip

## v0.9 Publish & Autopilot ✅
- [x] Publish YouTube (OAuth + upload terjadwal)
- [x] Publish Facebook Page Reels
- [x] Autopilot: pool video, jadwal produksi & slot posting (ADR 0003, `reelcraft autopilot`)

## v0.10 QC ✅
- [x] Gate kualitas per step (port `qc.py`, dipecah per pemeriksaan)
- [x] Auto-fix naskah & laporan QC di web (`reelcraft qc --fix`)

## v1.0 Siap pakai ✅
- [x] Mode service: start/stop di background, auto-start saat login (launchd / systemd, `reelcraft service`)
- [x] Logging terstruktur (structlog) + `reelcraft logs`
- [x] Dokumentasi pengguna & installer (`docs/PANDUAN.md`, `install.sh`)
- [x] Rilis pertama: push `main`, merge PR rilis

## Setelah 1.0 ✅
- [x] Project explainer dari engine claude-video, engine masuk repo (ADR 0008, 0009)
- [x] Claude Code dan Antigravity CLI sebagai provider AI (ADR 0010)
- [x] Suara explainer Gemini satu take, data peta bersumber, QC dengar (ADR 0011)

## Arah berikutnya

Disusun dari [PRODUCT.md](PRODUCT.md): satu channel, kualitas konsisten, Autopilot dengan kurasi.

### v1.1 Satu konfigurasi
- [x] Satu setting model AI untuk teks dan vision, dipakai reel dan explainer; `explainer_model` dihapus (ADR 0012)
- [x] Storyboard explainer ikut provider yang dipilih (Claude Code atau Antigravity)
- [x] Settings dikelompokkan per fungsi: AI, Suara & subtitle, Branding, Publishing, Channel, Reel, Explainer
- [x] Teks ElevenLabs yang usang diganti; perintah engine tidak bisa memakai kredit ElevenLabs

### v1.2 Channel dan niche
- [x] Daftar niche, masing-masing dengan format (reel/explainer) dan gaya (ADR 0013)
- [x] Autopilot bergiliran per niche; halaman Channel: niche, Autopilot, posting

### v1.3 Tinjau
- [x] Satu halaman Tinjau: stills yang menunggu approve, render siap tayang, episode gagal (ADR 0014)
- [x] Episode Autopilot mengisi slot hanya setelah disetujui; tolak dengan catatan untuk diperbaiki

### v1.4 Standar kualitas sebagai QC
- [x] Standar kualitas di PRODUCT.md sebagai pemeriksaan QC untuk kedua format (ADR 0015)
- [x] QC explainer tampil di laporan yang sama dengan reel: gate `stills` (narasi storyboard) dan `render` (file + dengar)

### v1.5 Fokus reel proses (ADR 0020)
- [x] Explainer, engine Remotion/Anicraft, tema dan gate stills dibuang
- [x] Posting otomatis YouTube/Facebook dibuang; approve = siap diunduh
- [x] Gate hak footage dan kolom `rights`/`license` dibuang; pencarian Pexels/Pixabay dibuang
- [x] Footage finder: sumber Bilibili/TikTok, kandidat ditandai sekali, pencarian maju terus (ADR 0021)
