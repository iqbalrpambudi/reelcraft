# 0005. Smart reframe: crop 9:16 dari beberapa sinyal + fokus dari AI

- Status: diterima
- Tanggal: 2026-11-21

## Konteks

Footage landscape ditempel utuh di atas latar blur, sehingga gambar hanya mengisi ~32% tinggi layar 9:16. Crop tengah atau satu metode deteksi saja sering salah: saliency tertarik ke pantulan, ketajaman gagal di shot tanpa bokeh, gerakan kosong saat adegan diam, dan wajah tidak selalu menjadi hal yang penting (adegan proses dengan tangan).

## Keputusan

- Mode background baru `smart`, menjadi default. Per klip dipilih satu jendela crop dari sumber, lalu ditaruh di atas latar blur seperti mode `blur`.
- Posisi jendela dari gabungan berbobot beberapa profil kolom: saliency (spectral residual), ketajaman (Laplacian), gerakan (optical flow dikurangi median), wajah (YuNet), dan region dari AI, dikali sedikit bobot ke tengah.
- AI vision (model `vision_model`) menilai tiap shot bersama narasinya: fokus `person`, `process`, atau `both`, plus region berbobot. Bobot sinyal mengikuti fokus itu; wajah hanya memimpin bila fokusnya `person`. Satu permintaan per 8 shot, saat Preview/Render, karena narasi baru ada setelah step Script.
- Lebar jendela adaptif: 9:16, 3:4, lalu 1:1, yang tersempit yang memuat ≥70% profil dan semua region wajib. Region yang lebih lebar dari jendela cukup terlihat bagian tengahnya. Bila orang dan benda wajib terlalu berjauhan, frame utuh dipakai (letterbox), bukan layar terbagi.
- Wajah yang terdeteksi tidak pernah terpotong: harus masuk utuh atau keluar utuh, kecuali tidak ada posisi yang memenuhi.
- Jendela diam per klip; pan linear hanya bila subjek bergeser lebih dari 25% lebar frame antara paruh awal dan akhir klip.
- Keyakinan = bagian sinyal yang jendela terbaiknya sendiri jatuh di dalam jendela terpilih. Di bawah 0,5 dicoba jendela lebih lebar; bila tetap ragu, frame utuh dipakai dan QC render menandai klip itu (`unsure-crop`, minor).
- Koreksi manual per klip di timeline (`focus`, `position`: left/center/right/full), lewat panel Timeline atau `PATCH /timeline/clips/{index}`. Koreksi ikut footage saat urutan ditukar; posisi tetap tidak butuh analisis maupun AI.
- Hasil di-cache di `framing.json` per klip (media, rentang sumber, hash narasi), dipakai bersama oleh Preview dan Render.

## Konsekuensi

- Bila AI gagal atau tidak tersedia, crop tetap jalan dari sinyal gambar saja (tercatat di log).
- Model YuNet (227 KB) diunduh sekali ke `<data dir>/models/` dan dicek SHA-256; bila gagal, deteksi wajah dilewati.
- Render sedikit lebih lama (analisis < 1 dtk per klip + satu panggilan AI per 8 klip) dan gambar diperbesar 1,33–1,78×, sedikit lebih lembut dari sumber.
- Footage vertikal tidak di-crop. Karena itu pencarian footage mengurutkan hasil vertikal lebih dulu, punya filter "Vertical only", dan Autopilot memilih vertikal setelah lisensi bebas.
