# 0021. Footage finder: kandidat ditandai sekali, pencarian maju terus

Tanggal: 2026-12-19. Status: diterima. Melengkapi ADR 0020.

## Konteks

Footage "proses" untuk reel dicari di TikTok dan Bilibili, bukan di sumber berlisensi. Satu cerita
butuh 8–20 klip, jadi pencarian berulang; tanpa ingatan, hasil teratas yang sama muncul lagi.

## Keputusan

- Tabel `footage` (satu baris per video, kunci URL yang dinormalisasi) dan `footage_sources`
  (kata kunci Bilibili atau akun TikTok, dengan `cursor`). Video yang sudah punya baris, apa pun
  statusnya (`new`, `candidate`, `rejected`, `error`), tidak pernah dibuka atau ditawarkan lagi.
- "Cari lagi" melanjutkan dari `cursor`, jadi hasil yang lebih dalam yang muncul, bukan yang sama.
- Pencarian jalan di thread latar dengan satu kunci global: Bilibili menolak (HTTP 412) bila
  diminta cepat, jadi tiap video dibuka dengan jeda 2 detik, dan penolakan menghentikan pencarian
  tanpa memajukan cursor.
- TikTok hanya bisa per akun (yt-dlp tidak punya pencarian kata kunci atau tag). Video lain bisa
  ditempel lewat URL.
- Kandidat dikirim ke project lewat `media.add_many`; unduhannya dikerjakan step Ingest.

## Akibat

- Bilibili bisa dicari dan dibuka metadatanya, tetapi unduhan oleh yt-dlp dari mesin ini ditolak
  CDN-nya (HTTP 403). TikTok terunduh, dengan resolusi lebih rendah dari yang dilaporkan probe.
- Kunci `av…` dan `BV…` dari satu video Bilibili tidak disatukan.
