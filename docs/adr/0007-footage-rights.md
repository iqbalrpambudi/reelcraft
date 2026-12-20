# 0007. Hak pakai footage: lisensi bebas, CC BY, atau izin

Tanggal: 2026-11-21. Status: digantikan ADR 0020 (hak footage diurus pemilik di luar aplikasi).

## Konteks

Autopilot memilih footage dari hasil pencarian dan, bila footage berlisensi bebas kurang, memakai
video YouTube biasa ("cek izin pemilik"). Video itu lalu terbit tanpa ditinjau siapa pun.
Footage Pexels dan Pixabay tidak cocok untuk konten proses/pertanian yang dituju, jadi sumber
utamanya tetap YouTube, lewat jalur yang sah: video berlisensi Creative Commons BY, atau izin
langsung dari pemiliknya. Efek visual (panah, pop-up, zoom) tidak mengubah status hak cipta.

## Keputusan

1. `Media` menyimpan `rights`, `license`, `author`:
   - `free`: dipakai tanpa syarat (host Pexels/Pixabay, public domain).
   - `credit`: CC BY; pemiliknya wajib disebut. BY-SA tidak termasuk: seluruh video harus ikut
     berlisensi BY-SA, dan itu tidak dipenuhi oleh kredit.
   - `permission`: pengguna menyatakan punya izin pemilik (atau footage sendiri).
   - `unknown`: selain itu, termasuk lisensi standar YouTube dan file lokal.
2. Step Ingest mengisi `license` dan `author` dari yt-dlp untuk URL dan menentukan `rights` dari
   host atau lisensi yang tercantum. `permission` dari pengguna tidak ditimpa; bila dicabut,
   `rights` kembali ke apa yang diizinkan lisensi situsnya.
3. Gate QC Edit melaporkan footage `unknown` di timeline: `blocker` untuk project Autopilot
   (tidak ada orang yang meninjau), `major` untuk project manual (pengguna yang memutuskan).
4. Membuat postingan menambahkan "Sumber footage:" ke deskripsi: footage `credit` dengan nama,
   lisensi, dan URL; footage `permission` dengan nama pemiliknya.
5. "Free licenses only" pada pencarian YouTube memakai filter Creative Commons milik YouTube.
   Autopilot selalu mencari dengan filter itu dan tidak lagi jatuh ke video YouTube biasa.

## Konsekuensi

- Label CC di YouTube adalah klaim pengunggah; reupload dengan label CC palsu tetap mungkin.
  Gate ini mengikuti label itu, bukan memverifikasi kepemilikan.
- Autopilot lebih sering gagal mencari footage; itu disengaja.
