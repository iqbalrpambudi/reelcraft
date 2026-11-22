# claude-video: pabrik video explainer papercut 9:16

Video short (TikTok/Reels/Shorts) bergaya papercut + 3D, dibuat dari kode: Remotion + three.js, voice over ElevenLabs,
caption kata per kata, SFX, dan musik opsional.

## Setup sekali
```bash
bash scripts/setup.sh     # cek node/pnpm/ffmpeg, pnpm install, buat .env (isi ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID)
```

## Plugin: `/video:<gaya> <prompt>`
Pasang sekali (dari folder repo ini), lalu bisa dipanggil dari folder mana pun:
```bash
claude plugin marketplace add "$PWD"
claude plugin install video@video-explainer --scope user
# lalu tambahkan ke ~/.claude/settings.json → "env": { "CLAUDE_VIDEO_HOME": "<path repo ini>" }
```
Contoh: `/video:3d-mini-city Kenapa simpang X macet, -6.31,106.72, 60 detik` atau
`/video:2d-dark-mystery teka-teki pria di lantai tujuh, 40 detik`. Perintah ini menjalankan `scripts/setup.sh`
lalu seluruh workflow `papercut-video` dengan gaya itu (tetap berhenti minta persetujuan sebelum memakai kredit ElevenLabs).
(Nama `claude-video` tidak bisa dipakai: prefix `claude-` dicadangkan untuk Anthropic.)

Tambah gaya baru: buat preset di `src/styles/presets.ts`, lalu salin `plugin/commands/3d-mini-city.md` menjadi
`plugin/commands/<gaya>.md` dan ganti nama gayanya. Langsung tersedia sebagai `/video:<gaya>` (plugin dibaca dari folder ini).

## Membuat video baru
1. Salin `projects/_template/` ke `projects/<nama-video>/`, lalu isi `brief.md` (ide atau naskah, bahasa, gaya, durasi).
2. Di Claude Code ketik: `/papercut-video <nama-video>` (atau ceritakan idenya langsung di chat).
3. Claude menulis naskah + storyboard dan membuat preview gambar (`public/projects/<nama-video>/stills/contact-sheet.png`),
   lalu **berhenti untuk minta persetujuanmu** sebelum memakai kredit ElevenLabs.
4. Setelah kamu setuju: voice over + SFX dibuat, lalu video dirender ke `out/<nama-video>.mp4`.

Musik: taruh file di `public/assets/music/` lalu sebutkan di brief.
Gambar/logo: taruh di `public/assets/images/` lalu sebutkan di brief.

## Gaya yang tersedia
`kraft-warm` (default, hangat) · `pastel-kids` (ceria) · `bold-editorial` (tegas, berita/bisnis) · `night-diorama` (gelap, sinematik, cocok 3D) ·
`mini-city` (kota mini 3D low-poly, peta jalan asli dari OpenStreetMap: flyover, landmark, rel kereta) ·
`dark-mystery` (vector 2D flat versi gelap, efek senter, untuk teka-teki/misteri) ·
`geo-map` (peta satelit, negara diisi bendera, kamera terbang antar negara; atau globe 3D MapLibre lewat `/video:3d-globe-map`) ·
`vox-detective` (kolase editorial ala investigasi: papan gabus, benang merah, stabilo, font mesin ketik).
Warna, font, dan tingkat "stop-motion" bisa diubah per video. Lihat `.claude/skills/papercut-video/references/style-presets.md`.

## Contoh
- `projects/demo`: Aturan 50/30/20 (Indonesia, kraft-warm, 2D + 3D)
- `projects/example-2d`: semua elemen 2D (bold-editorial)
- `projects/example-3d`: semua dunia 3D (night-diorama)
- `projects/example-city`: kota mini 3D (mini-city)
- `projects/example-dark-mystery`: teka-teki 2D gelap (dark-mystery)
- `projects/example-globe`: globe 3D, negara yang memindahkan ibu kota (geo-map + globe-map)

Lihat preview: `pnpm props <slug> && pnpm stills <slug>`. Render draft tanpa suara: `pnpm render <slug> --draft`.

Catatan lisensi: Remotion gratis untuk individu dan perusahaan ≤ 3 orang; di atas itu butuh company license (remotion.pro).
