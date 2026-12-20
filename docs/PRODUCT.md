# Produk: tujuan, ruang lingkup, ukuran sukses

Tanggal: 2026-12-19 (menggantikan versi 2026-11-22; lihat ADR 0020). Acuan untuk menerima atau
menolak fitur; ROADMAP disusun dari sini.

## Visi

Reelcraft adalah **studio pribadi untuk satu channel Shorts/Reels faceless berisi video "proses"**
(acuan: @fantasyy25 di YouTube, wise.fantasy di Instagram). Mesin menyusun video dari footage
proses nyata, narasi, subtitle, dan musik. Pemilik channel mengkurasi: memilih footage,
meninjau, menyetujui. Yang dikejar adalah **kualitas yang bagus dan konsisten**, bukan jumlah.

## Pengguna

Satu orang: pemilik channel, yang juga operator dan developernya. Tidak ada multi-user atau rilis
publik. Boleh bergantung pada setup lokal: checkout repo, CLI `claude` / `agy` yang sudah login.

## Bentuk video acuan

Dari tiga Short populer @fantasyy25 (35–68 detik):

- Footage nyata, vertikal atau di-crop; tanpa blur background; 2,5–5 detik per shot.
- Narasi Bahasa Indonesia (suara TTS), bergaya fakta unik, **hook kontras di 2 detik pertama**
  ("Saat banyak negara berusaha membasmi ..."), penutup yang menjawabnya.
- Subtitle 1–3 kata, huruf kapital tebal putih berpinggir hitam, bawah tengah.
- Watermark teks kecil, popup subscribe menjelang akhir, musik instrumental pelan, tanpa SFX.
- Satu proses per video, dirangkai dari banyak klip pendek dengan narasi sebagai benang ceritanya.

## Tujuan dan ukuran sukses

| Tujuan | Ukurannya |
|---|---|
| Kualitas bagus | Setiap video memenuhi **standar kualitas** (di bawah), dicek oleh QC, bukan oleh pemilik |
| Konsisten | Tidak ada video dengan cacat yang sudah pernah dikeluhkan; temuan pemilik menjadi pemeriksaan QC baru |
| Tidak asal jadi | Slot kosong lebih baik daripada video di bawah standar |
| Kurasi ringan | Pemilik cukup membuka satu halaman untuk melihat apa yang menunggu keputusannya |

## Model domain

```
Channel (satu)
├─ branding: watermark, popup subscribe, voice, gaya subtitle
└─ Episode (satu video)        dibuat manual dari footage pilihan
   ├─ pipeline reel + QC + tinjau
   └─ render untuk diunduh (posting dilakukan di luar aplikasi)
```

## Pipeline

`ingest → analyze → tag → script → voice → edit → preview → render`

- **Model AI**: satu setting `provider:model` untuk naskah, deskripsi scene, dan crop.
- **Suara**: TTS Gemini, Whisper untuk timestamp kata.
- **Footage**: URL atau file yang ditempel pemilik. Hak footage dianggap sudah diurus pemilik di
  luar aplikasi; asal tiap klip (`source`, `author`) tetap dicatat.

## Standar kualitas

Ditulis sebagai pemeriksaan QC, supaya mesin yang menolak, bukan pemilik.

- Hook diucapkan sejak detik 0; penutup menjawab hook.
- Narasi satu intonasi, jeda ≤ 0,6 s, loudness −14 ±1 LUFS, tanpa klik.
- Subtitle satu kata putih; watermark berpindah; popup subscribe di akhir.
- Fakta, angka, dan nama tidak dikarang.
- 45–58 s, shot 2,5–5 s, footage vertikal atau crop yang mengikuti subjek.
- Satu cerita per video; setiap kalimat dibuka shot yang cocok.

## Alur kerja pemilik

1. **Atur sekali**: model AI, suara, branding.
2. **Pilih footage** di Footage Finder, buat project, jalankan pipeline.
3. **Tinjau**: video siap tayang dan episode yang gagal QC.
4. **Setujui** artinya siap diunduh. **Tolak** dengan catatan → naskah dibuat ulang.

Produksi otomatis (Autopilot, niche) dihapus di ADR 0022; fondasinya akan dibangun ulang.

## Di luar ruang lingkup

- Format lain (explainer animasi, video AI-generated), multi-channel, multi-user, rilis publik.
- Posting otomatis ke platform; pemilik sudah punya alat sendiri.
- Data performa dari platform, editor timeline penuh.
