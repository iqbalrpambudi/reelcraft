# 0013. Niche channel sebagai tabel, Autopilot bergiliran

Tanggal: 2026-11-22. Status: digantikan ADR 0022.

## Konteks

PRODUCT.md: satu channel dengan beberapa niche, dan setiap niche punya format bawaan (reel atau
explainer). Sebelumnya niche adalah tiga setting teks (`autopilot_niche`, `autopilot_kind`,
`autopilot_style`), jadi satu channel hanya bisa punya satu tema dan satu format.

## Keputusan

1. Tabel `niches` (`theme`, `kind`, `style`, `created_at`) menggantikan ketiga setting itu. Niche
   adalah daftar entitas yang diedit dan dirujuk project, bukan nilai konfigurasi. Migrasi
   menjadikan setting lama (atau nilai bawaannya) niche pertama, lalu menghapus setting itu.
2. `Project.niche_id` (null untuk project manual; `SET NULL` bila niche dihapus) mencatat niche
   tempat video Autopilot dibuat.
3. Giliran: niche sesudah niche video Autopilot terakhir, berurutan menurut `created_at`, lalu
   kembali ke awal. Daftar "ide terakhir" untuk AI diambil dari niche yang sama. Tanpa niche,
   produksi menolak dengan pesan yang jelas.
4. Halaman **Channel** di web memuat niche, status Autopilot (dengan niche berikutnya), dan
   posting. Halaman Jobs kembali berisi antrean dan riwayat saja. Jadwal tetap di Settings →
   Channel. CLI: `reelcraft niche list | add | rm`.

## Akibat

- Urutan giliran hanya bisa diubah dengan menghapus lalu menambah ulang niche. Belum ada kolom
  urutan, karena belum dibutuhkan.
- Env `REELCRAFT_AUTOPILOT_NICHE` tidak berlaku lagi.
