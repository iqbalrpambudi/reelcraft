# 0006. Naskah satu cerita, satu shot per kalimat

Tanggal: 2026-11-21. Status: diterima.

## Konteks

QC Reels 3: narasi tidak jelas membahas apa, tanpa hook, dan beberapa scene tidak cocok dengan
kalimatnya. Penyebab:

- AI naskah hanya melihat deskripsi frame. Topik project kosong, jadi vlog masak ayam di desa
  ditebak sebagai "sate" dan diberi fakta sate (saus kacang) yang tidak ada di video.
- Pencocokan scene memetakan waktu narasi secara proporsional ke footage, ditambah kata yang sama.
  Dua setengah menit pertama footage adalah intro kebun, jadi narasi "bara" jatuh ke adegan meja,
  dan "tusukan" tidak cocok dengan kata "tusuk".

## Keputusan

Mengikuti cara kerja cliper-pro (`apps/api/app/services/narrative.py`):

1. Judul dan deskripsi video sumber (yt-dlp, tanpa unduh; file lokal: nama filenya) ikut dikirim.
2. Bila scene lebih banyak dari jumlah kalimat, AI memilih SATU rentang scene berurutan tentang
   satu subjek (mengikuti topik project bila diisi), shot pembukanya, dan topiknya. Kode
   melebarkan rentang bila shot yang cukup panjang kurang.
3. Kode memilih shot: pembuka dari AI, sisanya satu per irisan rentang (yang terpanjang).
4. AI menulis tepat satu kalimat per shot dengan peran tetap: pembuka, apa & kenapa, tahap,
   tantangan (boleh jadi tahap biasa), hasil, penutup. Aturan: tetap di topik, jangan mengarang
   angka, tempat, nama, atau nama hidangan yang tidak disebut sumber, tanpa klaim kesehatan.
5. Pasangan kalimat -> scene disimpan di `script_scenes.json` (kunci: teks kalimat). Step Edit
   membuka setiap segmen dengan scene itu; slot lain tetap dicocokkan seperti sebelumnya, tanpa
   memakai scene yang dicadangkan untuk kalimat lain. Kalimat yang diedit manual kehilangan
   pasangannya dan kembali ke pencocokan kata.

Target narasi 40 dtk (9 kalimat, 4,5 dtk per kalimat).

## Konsekuensi

- Satu panggilan AI teks tambahan (pemilihan rentang) bila scene > 9.
- Bila AI menulis jumlah kalimat yang berbeda, pasangan tidak disimpan dan pencocokan kata dipakai.
- Pada salinan Reels 3: rentang memilih seluruh proses masak (scene 22-120), naskah 39,5 dtk,
  setiap segmen dibuka dengan scene yang sesuai.
