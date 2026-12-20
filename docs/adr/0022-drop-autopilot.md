# 0022. Autopilot dan niche dihapus

Tanggal: 2026-12-19. Status: diterima. Menggantikan ADR 0003 dan 0013.

## Konteks

Fokus produk sekarang video "proses" dari footage yang dipilih sendiri di Footage Finder
(ADR 0020, 0021). Autopilot mencari footage sendiri dari sumber yang sudah dihapus, dan pemilik
ingin membangun ulang fondasi produksi otomatis dari nol, bukan menambal yang lama.

## Keputusan

- Hapus Autopilot (jadwal, pool, `reelcraft autopilot`), niche (`reelcraft niche`, halaman
  Channel), thread scheduler, dan modul `ai/ideas`.
- Migrasi membuang tabel `niches`, kolom `projects.autopilot` dan `projects.niche_id`, serta
  setting `autopilot*`. Project yang dibuat Autopilot tetap ada sebagai project biasa.
- Review tetap ada dan berlaku untuk semua project: render yang belum disetujui dan run yang gagal.

## Akibat

- `reelcraft serve` hanya menjalankan worker pipeline.
- Jalankan build ini di `~/.reelcraft` hanya setelah backup: migrasi menghapus data niche.
