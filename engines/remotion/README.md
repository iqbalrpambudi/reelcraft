# Remotion engine: video explainer 9:16 (`engines/remotion/`)

Video short (TikTok/Reels/Shorts) dibuat dari kode: Remotion + three.js, caption kata per kata, SFX dari library, dan
musik opsional. Suara narasi dibuat reelcraft (Gemini, satu take) lalu ditulis ke `public/projects/<slug>/timing.json`.

## Setup sekali
```bash
bash scripts/setup.sh     # cek node/pnpm/ffmpeg, pnpm install
```

## Membuat video baru
Lewat dashboard reelcraft: buat project explainer, isi topik, pilih gaya, lalu Run. Agent menulis brief + storyboard
dan membuat stills; setelah kamu Approve, suara Gemini dibuat dan video dirender.

Dari terminal (tanpa suara): salin `projects/_template/` ke `projects/<nama-video>/`, isi `brief.md`, lalu di Claude
Code ketik `/explainer-video <nama-video>`. Hasilnya storyboard + `public/projects/<nama-video>/stills/contact-sheet.png`.

Musik: taruh file di `public/assets/music/` lalu sebutkan di brief.
Gambar/logo: taruh di `public/assets/images/` lalu sebutkan di brief.

## Gaya yang dipakai
2D: `geo-map` (peta satelit, negara diisi bendera) · `dark-mystery` (vector 2D gelap untuk teka-teki/misteri) ·
`paper-cut` (kertas sobek, preset `kraft-warm`, `pastel-kids`, `bold-editorial`, `vox-detective`).
3D: `globe` (globe 3D, rute) · `mini-city` (kota mini 3D dari OpenStreetMap). Tema `2d-flat` digambar engine Anicraft.
Lihat `.claude/skills/explainer-video/references/style-presets.md`.

## Contoh
- `projects/eropa-bendera-salib`: peta satelit (geo-map + world-map)
- `projects/example-globe`: globe 3D, negara yang memindahkan ibu kota (geo-map + globe-map)
- `projects/example-dark-mystery`: teka-teki 2D gelap (dark-mystery)
- `projects/example-city`: kota mini 3D (mini-city)

Lihat preview: `pnpm props <slug> && pnpm stills <slug>`. Render draft: `pnpm render <slug> --draft`.

Catatan lisensi: Remotion gratis untuk individu dan perusahaan ≤ 3 orang; di atas itu butuh company license (remotion.pro).
