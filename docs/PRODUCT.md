# Produk: tujuan, ruang lingkup, ukuran sukses

Tanggal: 2026-11-22. Acuan untuk menerima atau menolak fitur; ROADMAP disusun dari sini.

## Visi

Reelcraft adalah **studio pribadi untuk menjalankan satu channel Shorts/Reels faceless**. Mesin
memproduksi video setiap hari. Pemilik channel mengkurasi: menentukan niche, meninjau, menyetujui.
Yang dikejar adalah **kualitas yang bagus dan konsisten**, bukan jumlah video.

## Pengguna

Satu orang: pemilik channel, yang juga operator dan developernya.

- Tidak ada pengguna lain, multi-user, atau rilis publik. Installer, release-please, dan PANDUAN
  untuk orang awam tidak dikembangkan lagi (yang ada dibiarkan).
- Boleh bergantung pada setup lokal pemilik: checkout repo, CLI `claude` / `agy` yang sudah login,
  engine `claude-video/`.

## Tujuan dan ukuran sukses

| Tujuan | Ukurannya |
|---|---|
| Kualitas bagus | Setiap video memenuhi **standar kualitas** formatnya (di bawah), dicek oleh QC, bukan oleh pemilik |
| Konsisten | Tidak ada video yang tayang dengan cacat yang sudah pernah dikeluhkan; temuan pemilik menjadi pemeriksaan QC baru |
| Tidak asal jadi | Slot posting kosong lebih baik daripada video di bawah standar; produksi berhenti, bukan menurunkan standar |
| Kurasi ringan | Pemilik cukup membuka satu tempat untuk melihat apa yang menunggu keputusannya |

Pertanyaan saat menilai fitur: apakah fitur ini **menaikkan kualitas, membuatnya lebih konsisten,
atau membuat kurasi lebih ringan tanpa menurunkan kualitas?** Kalau tidak, tunda.

## Model domain

```
Channel (satu)
├─ branding: watermark, popup subscribe, voice, gaya subtitle
├─ jadwal: jam produksi, slot posting, platform, ukuran pool
└─ Niche (beberapa)            mis. "proses kerajinan" → reel, "geografi" → explainer
   └─ Episode (satu video)     format reel | explainer, dibuat manual atau oleh Autopilot
      ├─ pipeline sesuai format
      ├─ QC + tinjau
      └─ Post (YouTube, Facebook)
```

- Untuk sementara hanya satu channel; konfigurasinya tetap di Settings.
- Niche adalah daftar, bukan satu teks. Autopilot bergiliran di antara niche.
- Setiap niche punya format bawaan. Format menentukan metode produksi; semua yang lain sama.

## Dua metode produksi, satu konfigurasi

| | Reel | Explainer |
|---|---|---|
| Bahan | footage berlisensi (CC BY, bebas, atau izin) | riset dan data bersumber (OSM, Wikidata, web) |
| Pipeline | ingest → analyze → tag → script → voice → edit → preview → render | storyboard → stills → voice → render |
| Risiko utama | hak cipta | fakta atau data salah |
| Titik tinjau | hasil render | stills sebelum voice, lalu hasil render |

**Yang sama untuk kedua format** (satu setting, satu tempat):

- **Model AI**: satu setting `provider:model` untuk teks dan vision: naskah, ide, deskripsi scene,
  dan storyboard. Pilih `claude-code:*`, keduanya memakai Claude Code. Pilih `antigravity:*`,
  keduanya memakai Antigravity. Tidak ada model khusus explainer.
- **Suara**: TTS Gemini, voice, Whisper.
- **Branding dan subtitle**: watermark, popup subscribe, font, warna.
- **Channel**: niche, jadwal, platform, pool.

Setting khusus format hanya yang memang melekat pada metodenya: background/crop dan key pencarian
footage (reel), lokasi engine (explainer).

## Standar kualitas

Standar ditulis sebagai pemeriksaan QC, supaya mesin yang menolak, bukan pemilik.

**Semua format**
- Hook diucapkan sejak detik 0; penutup menjawab hook.
- Narasi satu intonasi, jeda ≤ 0,6 s, loudness −14 ±1 LUFS, tanpa klik.
- Subtitle satu kata putih; watermark berpindah; popup subscribe di akhir.
- Fakta, angka, dan nama tidak dikarang: harus ada di sumber.

**Reel** (acuan: @Fantasyy25)
- 45–58 s, shot 2,5–5 s, footage vertikal atau crop yang mengikuti subjek.
- Satu cerita per video; setiap kalimat dibuka shot yang cocok.
- Footage tanpa hak pakai yang jelas tidak boleh tayang.

**Explainer**
- SFX tidak lebih keras dari narator, maks. 1 per scene.
- Subjek memenuhi frame, label lebih kecil dari judul, satu ukuran headline.
- Rute digambar sebagai garis; koordinat dari OSM/Wikidata.

## Alur kerja pemilik

1. **Atur sekali**: model AI, suara, branding, daftar niche dan formatnya, jadwal.
2. **Autopilot memproduksi** sesuai jadwal, bergiliran per niche.
3. **Tinjau**: satu halaman berisi episode yang menunggu keputusan: stills explainer yang perlu
   di-approve, hasil render yang siap tayang, dan episode yang gagal QC.
4. **Setujui** → mengisi slot posting. **Tolak** dengan catatan → diperbaiki, dan bila cacatnya
   umum, dijadikan pemeriksaan QC.
5. Episode manual memakai alur yang sama, hanya dimulai dari pemilik.

Halaman per step (stepper) tetap ada untuk detail dan perbaikan, tapi bukan alur utama.

## Di luar ruang lingkup (untuk sekarang)

- Multi-channel, multi-user, rilis publik.
- Data performa dari platform (views, retensi). Ukuran suksesnya adalah kualitas; boleh ditambah
  nanti untuk memilih niche.
- Format ketiga.
- Edit manual yang lebih dalam (editor timeline penuh).

## Celah dari kondisi sekarang

| Kondisi sekarang | Seharusnya |
|---|---|
| `text_model`, `vision_model`, `explainer_model` terpisah | satu model AI, dipakai kedua format |
| Storyboard hanya bisa lewat Claude Code | ikut provider yang dipilih (Claude Code atau Antigravity) |
| Satu `autopilot_niche`, satu `autopilot_kind` | daftar niche, masing-masing dengan format |
| Settings dikelompokkan per format (Explainer, Autopilot) | dikelompokkan per fungsi (AI, Suara, Branding, Channel) |
| Autopilot langsung tayang, explainer Autopilot dianggap disetujui | episode Autopilot masuk antrean tinjau sebelum mengisi slot |
| Tinjau tersebar (stepper, Jobs, Approve) | satu halaman Tinjau |
| QC penuh hanya untuk reel; explainer hanya QC audio | standar kualitas kedua format sebagai pemeriksaan QC |
| Teks UI masih menyebut kredit ElevenLabs | suara explainer sudah Gemini (ADR 0011) |
