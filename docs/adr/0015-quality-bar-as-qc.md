# 0015. Standar kualitas sebagai gate QC

Tanggal: 2026-11-22. Status: diterima. Melengkapi ADR 0011 (QC dengar explainer).

## Konteks

PRODUCT.md menulis standar kualitas per format dan memintanya dicek mesin, bukan pemilik.
Sebelumnya gate QC hanya untuk reel. Explainer hanya mendapat QC dengar di dalam step render,
dengan laporan terpisah (`qc.json`) yang tidak tampil di dashboard maupun Tinjau.

## Keputusan

1. Gate didaftar per jenis project (`pipeline/qc.GATES`):
   - reel: `script`, `voice`, `edit`, `render`;
   - explainer: `stills`, `render`.

   Runner menjalankan gate untuk keduanya. Laporan disimpan di `qc/<step>.json` yang sama, jadi
   panel QC dan Tinjau membaca keduanya dengan satu cara.
2. Gate `stills` memakai pemeriksaan narasi naskah reel pada narasi storyboard. Temuannya tidak
   bisa diperbaiki otomatis, karena storyboard milik agent; perbaikannya lewat Revise. Brief tanpa
   tautan sumber dinilai major.
3. Gate `render` dipakai kedua jenis. Ia memeriksa:
   - ukuran dan durasi file;
   - hook sejak detik 0 (major);
   - QC dengar: klik dan loudness (blocker); jeda panjang dan SFX lebih keras dari narator
     (major, tampil di Tinjau tanpa menggagalkan render).

   Posisi narasi diambil dari `voice.json` untuk reel atau `props.json` engine untuk explainer.
   - Reel juga dicek panjangnya 45–58 s (major) dan branding yang belum diisi (minor).
   - Explainer juga dicek maks. 1 SFX per scene (major).
4. Pembangkit diarahkan ke standar yang sama, supaya QC tidak menandai setiap video:
   - naskah reel menargetkan 50 s;
   - pemangkas jeda TTS dan QC dengar memakai satu ambang (`media.audio.HEARD`).

## Akibat

- Video yang gagal standar dengar tidak sampai Tinjau. Yang major tampil sebagai temuan di Tinjau.
- Belum dicek mesin: panjang shot 2,5–5 s (pemilihan shot masih 2,0–3,5 s dari cliper-pro), isi
  visual explainer, dan branding di render explainer (engine belum mendukung watermark/subscribe).
