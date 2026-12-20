# 0024. Media pool mengisi footage; pencarian Archive.org dihentikan

Tanggal: 2026-12-20. Status: diterima. Mengubah ADR 0021.

## Konteks

Footage finder (ADR 0021) sudah menjadi tempat kurasi: video ditandai sekali, kandidat disimpan.
Fase Footage di project masih punya pencarian sendiri (YouTube dan Archive.org), sehingga ada dua
jalan masuk footage dan kurasi di finder tidak dipakai.

## Keputusan

- Dua nama, dua tugas: **Media pool** (halaman, rute `/pool`) mengumpulkan dan menyaring video;
  **Footage** (fase project) adalah klip yang dipakai satu video, dipilih dari kandidat pool.
- Alurnya satu arah: pool menandai, project menarik. Fase Footage menampilkan kandidat yang belum
  ada di project (dicocokkan lewat URL) dan memasukkannya lewat `POST /finder/send`. Halaman pool
  tidak lagi punya tombol "Add to project".
- Archive.org dihapus. Panel "Find footage" hilang dari fase Footage. Pencarian YouTube
  (`/discover`, `reelcraft media find`) tetap ada di backend sampai diputuskan apakah ia pindah
  menjadi sumber di pool.
- URL tempel dan unggah file tetap ada di fase Footage.

## Akibat

- Kode dan nama berkas masih memakai `finder` (API `/finder`, `Finder.tsx`); hanya label dan rute
  web yang berganti.
