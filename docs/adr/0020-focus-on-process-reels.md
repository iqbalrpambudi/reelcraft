# 0020. Fokus ke reel "proses", explainer dan posting otomatis dibuang

Tanggal: 2026-12-19. Status: diterima. Menggantikan ADR 0008, 0009, 0011, 0016, 0017, 0019; mengubah
ADR 0018 (tidak ada `engines/`) dan ADR 0013/0014 (niche tanpa format, approve tanpa slot posting).

## Konteks

Tujuan repo menyempit: video short "proses" seperti channel acuan (@fantasyy25, wise.fantasy).
Tiga Short acuan dianalisa: footage nyata vertikal 2,5–5 detik per shot, narasi Bahasa Indonesia
dengan hook kontras di 2 detik pertama, subtitle 1–3 kata, watermark teks, popup subscribe, BGM
pelan, 35–68 detik. Itu adalah pipeline reel yang sudah ada; explainer animasi tidak dipakai.
Pemilik juga sudah punya alat sendiri untuk memposting.

## Keputusan

- Hapus format explainer: `engines/remotion`, `engines/anicraft`, tema, `ai/agent.py`, gate QC
  `stills`, kolom `projects.kind`, `niches.kind`, `niches.style`. Project explainer yang ada
  dihapus oleh migrasi `c4a7d1e8f2b6` (enginenya hilang, jadi tidak bisa dibuka lagi).
- Hapus posting otomatis ke YouTube/Facebook dan tabel `accounts`/`posts`. Autopilot tetap
  memproduksi; approve artinya "siap diunduh".
- Gate hak footage dibuang: pemilik menyatakan lisensi footage sudah diurus di luar aplikasi,
  jadi QC `unlicensed`, kolom `media.rights`/`media.license`, dan tombol izin dihapus. Kolom
  `source` dan `author` tetap mencatat asal tiap klip. Autopilot tetap meminta hasil pencarian
  berlisensi (`free_only`) karena tidak ada orang yang menonton sebelum video dibuat.
- Pencarian footage Pexels/Pixabay dibuang; footage datang dari URL yang ditempel pemilik.

## Akibat

- Satu produk, satu pipeline (`ingest → analyze → tag → script → voice → edit → preview → render`).
- Folder project explainer di disk tidak dihapus migrasi.
- Perubahan dikerjakan dalam tiga commit di branch `refactor/focus-process-reels`.
