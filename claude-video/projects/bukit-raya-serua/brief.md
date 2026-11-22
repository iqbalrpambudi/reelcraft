# Brief: Rekayasa Lalu Lintas Jl. Bukit Raya Serua (Beban 5 Jalur)

## Ide atau naskah
Video explainer 9:16 bergaya `mini-city` (90 detik) yang membahas kenapa Jalan Bukit Raya, Serua, Ciputat, Tangerang Selatan
(`-6.311261239715379, 106.72225724787492`) selalu macet parah setiap jam sibuk (*rush hour*) karena menanggung beban pertemuan
dari **5 jalur**, beserta rekomendasi perbaikan jalur dan rekayasa lalu lintasnya.

### Data jalan dari OpenStreetMap (`pnpm map bukit-raya-serua --point bukitraya=-6.311261239715379,106.72225724787492 --radius 1000`):
- **Koridor Jl. Bukit Raya** (`[0.25, -0.92]` s/d `[1.33, 5.97]`, tercatat sebagai *Jalan Ciater* di OSM): segmen penghubung pendek sepanjang ±140 meter di titik `[0, 0]` dengan dua simpang rapat di ujung utara dan selatan.
- **5 Jalur yang membebani Jl. Bukit Raya**:
  1. **Jl. Aria Putra Raya (Timur)** — dari arah Ciputat (`[20.21, -1.05] → [0.25, -0.92]`, 2 lajur).
  2. **Jl. Aria Putra Raya (Barat Laut)** — dari arah Kedaung / Pamulang (`[-16.07, -12.04] → [-0.34, -1.35] → [0.25, -0.92]`, 2 lajur).
  3. **Jl. Suka Bakti I – Jl. Merpati II (Utara)** — jalur potong ke arah Bintaro / Boulevard UPJ (`[-0.34, -1.35] → [-1.44, -10.34] → [3.59, -43.99]`, 1 lajur sempit dipakai 2 arah).
  4. **Jl. Bukit Indah – Jl. Sarua (Barat Daya)** — dari arah Serua / BSD (`[-20.21, 31.46] → [-3.46, 22.09] → [1.33, 5.97]`, 2 lajur).
  5. **Jl. Suka Mulya Raya (Selatan/Tenggara)** — dari arah Serua Indah (`[15.4, 59.19] → [5.24, 24.38] → [1.33, 5.97]`, 1–2 lajur).
- **Kondisi jaringan sekitar (OSM)**:
  - **Jembatan Jl. Merpati Raya** (`[8.79, -41.67] → [9.29, -41.4]`) berstatus `construction` (sedang diperbaiki), memutus akses langsung ke simpang **Jl. Boulevard UPJ** (`[4.12, -43.81]`).
  - **Jl. Suka Damai Raya** (`[20.21, -1.05] → [24.17, -45.38]`) dan **Jl. Bukit Nusa Indah** (`[-16.07, -12.04] → [-42.97, -10.11]`) menjadi konektor pengalihan di sisi timur dan barat.

### Analisis & Rekomendasi Rekayasa Lalu Lintas:
1. **Masalah Utama**:
   - **Beban 5 Jalur di Leher Botol 140 Meter**: Lima arus bertemu di segmen pendek Jl. Bukit Raya yang diapit dua simpang terlalu dekat, sehingga antrean satu simpang langsung mengunci simpang lainnya (*gridlock*).
   - **Konflik Silang (*Crossing*)**: Kendaraan dari 5 arah saling memotong saat belok kanan di simpang utara (Aria Putra) dan simpang selatan (Bukit Indah – Suka Mulya).
   - **Efek Domino Jembatan Merpati Raya & Suka Bakti Sempit**: Penutupan jembatan Merpati Raya membuat arus memutar lewat Suka Damai Raya lalu memaksa masuk ke Suka Bakti I – Merpati II yang hanya satu lajur dua arah.
2. **Rekomendasi Perbaikan & Rekayasa**:
   - **Solusi 1 (Sistem Satu Arah Jam Sibuk)**: Jadikan Jl. Suka Bakti I – Merpati II satu arah ke utara menuju Bintaro pada jam sibuk pagi (dan sebaliknya saat jam pulang sore); alihkan arus arah berlawanan lewat Jl. Aria Putra Raya yang 2 lajur.
   - **Solusi 2 (Kanalisasi Median & Larangan Belok Kanan)**: Pasang pembatas median di sepanjang 140 meter Jl. Bukit Raya untuk menutup *crossing* belok kanan langsung; terapkan belok kiri langsung + putar balik terarah (*U-turn* terlindung).
   - **Solusi 3 (Pengalihan Arus Awal / *Early Diversion*)**: Pasang rambu pengalihan sejak simpang Jl. Suka Damai Raya (timur) dan Jl. Bukit Nusa Indah (barat) agar arus terusan ke Bintaro langsung lewat koridor utama Aria Putra – Merpati Raya tanpa membebani Bukit Raya.
   - **Solusi 4 (Pelebaran Mulut Simpang & Zona Steril 50 Meter)**: Perbaiki geometrik mulut simpang (*flaring* lajur belok kiri), tutup drainase terbuka jadi bahu jalan, larang parkir/ngetem 50 meter dari simpang, dan sinkronkan petugas/APILL di kedua ujung.

## Bahasa
id

## Gaya animasi
mini-city

## Durasi target
90 detik

## Voice
<!-- default .env -->

## Musik
<!-- tanpa musik -->

## Catatan tambahan
Data jaringan jalan, jumlah lajur, arah, dan status konstruksi jembatan berasal dari OpenStreetMap; skema rekayasa lalu lintas merupakan analisis dan rekomendasi berbasis peta.
