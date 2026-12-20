# 0026. Posting lewat eksis (REST API), default draft

Tanggal: 2026-12-20. Status: diterima. Mengubah ADR 0020 (bagian "hapus posting otomatis").

## Konteks

ADR 0020 membuang posting otomatis ke YouTube/Facebook karena pemilik punya alat sendiri. Pemilik
kini memakai eksis (penjadwal sosmed pihak ketiga) dan ingin video yang disetujui bisa dikirim
langsung dari aplikasi. MCP eksis hanya untuk sesi Claude, bukan runtime aplikasi.

## Keputusan

- Backend memanggil REST eksis (`https://api.eksis.io/v1`) dengan API key: unggah dua langkah
  (`/media/uploads` → PUT → `/media/{id}/complete`), `POST /posts`, `GET /posts/{id}`.
- Modul `reelcraft/publish/eksis.py` (klien), `services/publishing.py` (`post`, `refresh`).
  Tanpa tabel baru; jawaban eksis disimpan di `eksis.json` per project.
- Hanya video yang sudah disetujui. Mode bawaan `draft`: tidak ada yang tayang sebelum pemilik
  mempublikasikannya di eksis. `schedule` dan `now` tersedia lewat API, belum lewat UI.
- API key dan id channel ada di Pengaturan > Posting. REST eksis butuh plan berbayar.

## Akibat

- Tidak ada akun/tabel `posts` seperti sebelum ADR 0020; status asli ada di eksis.
- Autopilot tidak memposting sendiri: pengiriman tetap tindakan pemilik.
