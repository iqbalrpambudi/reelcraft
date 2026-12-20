# 0011. Explainer: suara Gemini satu take, data peta bersumber, QC dengar

Tanggal: 2026-11-22. Status: digantikan ADR 0020. QC dengar (poin 5) kini dijalankan gate `render` yang sama (jeda dan SFX hanya major, ADR 0015)
dengan reel dan dilaporkan di `qc/render.json`, bukan `qc.json` (ROADMAP v1.4).

## Konteks

Video explainer pertama dari dashboard ("Jalur Kereta Terpanjang") terasa kaku. Pengukuran pada
render-nya menunjukkan:

- Suara ElevenLabs dibuat per scene, ditambah lead-in 0,25 s dan tail 0,45 s per scene, sehingga
  ada jeda 0,8–1,07 s antarkalimat dan intonasinya mulai ulang di setiap scene.
- SFX library (pop, paper swipe) berpuncak −0,1 dBFS, lebih keras daripada narator, dan muncul
  1–4 kali per scene.
- Kamera globe terlalu jauh, label peta lebih besar daripada judul, dan ukuran judul berubah-ubah.
- Peta di bola terlihat menggembung karena FOV MapLibre 36,87°.
- Rute kereta tidak digambar. Koordinat dan fakta ditulis dari ingatan.

## Keputusan

1. **Suara**: step `voice` explainer di reelcraft membuat satu take Gemini (`ai/tts.synthesize`)
   untuk seluruh narasi.
   - Whisper + `align` memberi waktu per kata. Take dipotong per scene di tengah jeda, dengan
     fade 10 ms (`media/audio.split`). Hasilnya `timing.json` dengan `"gapless": true`; engine lalu
     hanya menambah lead-in/tail di awal dan akhir video.
   - Tidak ada instruksi gaya di depan teks: diuji, Gemini membacanya keras-keras.
   - Take ditolak bila ada scene yang kurang dari 60% katanya terdengar (kata bilangan tidak
     dihitung, karena Whisper menulisnya sebagai angka; scene dengan < 4 kata hanya masuk hitungan
     total).
   - Titik potong digeser ke bagian paling sunyi dalam ±0,6 s, karena waktu kata bilangan hanya
     perkiraan. Pada take uji, semua potongan jatuh di −56 sampai −73 dB.
   - Di-cache dengan hash narasi + model + voice.
   - ElevenLabs (`pnpm tts`/`pnpm sfx`) tidak lagi dipanggil reelcraft.
2. **SFX**: library dinormalkan ke puncak −12 dBFS dengan attack 5 ms, ditambah dua bunyi lembut
   buatan ffmpeg (`soft air whoosh`, `soft tick`). `validate` menolak:
   - cue di luar library,
   - lebih dari 1 SFX per scene,
   - bunyi kertas di gaya `geo-map`.
3. **Data peta**: `pnpm geo --places/--route` mengambil koordinat dari sumber, tidak pernah dari
   ingatan.
   - Kota: Nominatim (OSM), dengan pusat kota dari Wikidata P625.
   - Rute: relasi OSM, ditemukan lewat Wikidata P402 atau ID relasinya. Jalur via titik yang
     digeocode dipakai hanya bila OSM tidak punya relasi; jalur ini ditandai `approximate`.
   - Sumber dan `lengthKm` ditulis di brief.
   - Trans-Siberia dari OSM: 9.275 km, dibanding 9.289 km resmi.
4. **Globe**:
   - FOV 8° (dipilih pengguna dari perbandingan 36,87/15/8).
   - Pitch ≤ 10.
   - Prop `routes` menggambar garis yang tumbuh saat disebut.
   - Label memakai `place:` dan berukuran 34–72 px.
   - Setelah hook, setiap `to` wajib `fit` pada subjek. Hook minimal zoom 2,5.
   - Ukuran headline satu untuk seluruh video, dan kata yang di-highlight diberi jarak.
5. **QC dengar** (`media/qc.check`) setelah render: jeda > 0,6 s, SFX di atas suara narator, klik,
   dan loudness di luar −14 ±1 LUFS menggagalkan step `render`. Temuannya disimpan di `qc.json`.
   Pada render lama, QC ini menemukan 4 jeda, 14 SFX terlalu keras, dan klik di awal scene, sesuai
   keluhan pengguna.
6. Aturan baru di workflow (`SKILL.md`): fakta wajib dibuka lewat WebSearch/WebFetch dengan URL +
   kutipan di brief, rute wajib digambar, dan checklist detail mikro sebelum checkpoint.

## Akibat

- Explainer kini butuh `gemini_api_key` dan model Whisper (diunduh sekali), sama seperti reel.
  Intonasi Gemini tidak bisa diatur per kata.
- Overpass/Nominatim/OSM API adalah layanan publik dengan batas pemakaian. Hasilnya di-cache di
  `claude-video/.cache/osm`.
- Proyek lama yang memakai SFX kertas, banyak SFX per scene, label `lon/lat`, atau pitch > 10 tidak
  lagi lolos `validate` sampai disesuaikan. Contoh-contoh di repo sudah disesuaikan.
