# 0017. Project anicraft: animasi vektor 2D dari engine Anicraft

Tanggal: 2026-11-26. Status: digantikan ADR 0020; `kind = "anicraft"` diganti tema `2d-flat` di ADR 0019.

## Konteks

Engine `claude-video` (Remotion, ADR 0008/0016) kuat untuk peta, globe 3D, dan preset tetap,
namun untuk animasi vektor 2D penuh layar (*fullscreen* 9:16) dengan banyak elemen mikro yang
bergerak organik (awan, burung, lalu lintas, sorot lampu, kereta/objek multi-layer, kamera
halus), engine **Anicraft** (berbasis SVG + timeline multi-scene + motion tween + audio track
langsung ke MP4) memberi hasil yang jauh lebih hidup dan fleksibel.

Pengguna ingin menambahkan Anicraft sebagai modul terpisah di `reelcraft` yang tetap memakai
dashboard, antrean job, checkpoint preview stills (Approve/Revise), Gemini TTS satu take
(ADR 0011), QC render, Autopilot, dan publish yang sudah ada.

## Keputusan

1. `Project.kind` ditambah nilai `"anicraft"` (terpisah dari `"reel"` dan `"explainer"`). Tidak
   perlu migrasi skema DB karena kolom `projects.kind`, `projects.template`, `niches.kind`, dan
   `niches.style` sudah bertipe string.
2. Template/gaya awal untuk `anicraft` adalah `"2d-flat"` (`ANICRAFT_STYLES`), disimpan di
   `Project.template` dan `Niche.style`. Daftar gaya dipisah dari `explainer` agar gaya baru
   di atas engine Anicraft + gambar SVG dapat ditambah kapan saja tanpa menyentuh `claude-video`.
3. Engine tinggal di `anicraft-engine/` (sejajar `claude-video/`), berisi:
   - `kit/` — komponen SVG 2D reusable (`flat2d.py`, dan modul gaya lain di masa depan);
   - `scripts/mcp_client.py` — klien JSON-RPC stdio ke binary MCP server Anicraft;
   - `scripts/builder.py` — helper `AnicraftBuilder` untuk merakit multi-scene, tween, kamera,
     subtitle, dan audio TTS/SFX;
   - `scripts/cli.py` — perintah `validate`, `stills`, dan `render`.
4. Pipeline `ANICRAFT_STEPS` memakai 4 step yang sama dengan explainer: `storyboard`, `stills`,
   `voice`, `render`, dengan checkpoint Approve/Revise di `stills`, QC gate di `stills` dan
   `render`, serta Gemini TTS satu take yang berbagi implementasi dengan `explainer/voice.py`.
5. Pengaturan baru di Settings: `anicraft_engine_home` (bawaan: `anicraft-engine/` di repo) dan
   `anicraft_command` (perintah untuk menjalankan MCP server Anicraft, mis. `anicraft --mcp`).
6. Endpoint `/api/v1/projects/{id}/explainer` (get, revise, approve) dan halaman review/dashboard
   menerima `explainer` maupun `anicraft` karena kontrak artefak keduanya identik
   (`storyboard.json`, `brief.md`, `stills/contact-sheet.png`, `notes.md`, `revision.txt`,
   `approved.txt`, `props.json`, `render.mp4`). Endpoint `/api/v1/anicraft-styles` menyajikan
   daftar gaya Anicraft untuk form Brief dan Channel Niches.

## Akibat

- `claude-video` (Remotion) tidak berubah dan tetap berjalan berdampingan dengan `anicraft`.
- Proyek `anicraft` dapat diproduksi manual maupun lewat Autopilot, lengkap dengan review stills,
  revisi interaktif, suara Gemini satu take yang sinkron per scene, QC audio, dan publish.
- Menambah gaya baru di Anicraft (mis. `storybook`, `isometric`) cukup menambah entri di
  `anicraft/engine.py` (`STYLES`), modul komponen di `anicraft-engine/kit/`, dan bagian panduan di
  `.claude/skills/anicraft-video/SKILL.md`.
