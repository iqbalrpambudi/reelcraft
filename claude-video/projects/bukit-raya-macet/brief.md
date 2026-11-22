# Brief: Kenapa Bukit Raya selalu macet?

## Ide atau naskah
Explainer rekayasa lalu lintas + rekomendasi perbaikan jalur di simpang Jalan Bukit Raya, Serua, Ciputat, Tangerang Selatan
(-6.311261239715379, 106.72225724787492), yang selalu macet di jam kerja. Ditambah perbaikan jembatan di Jalan Merpati Raya
(-6.303751165013946, 106.72386998182026). Naskah padat dan mudah dimengerti.

Data jalan dari OpenStreetMap (`pnpm map bukit-raya-macet --point bukitraya=-6.311261239715379,106.72225724787492 --point jembatan=-6.303751165013946,106.72386998182026 --radius 1100`):
- Titik Bukit Raya = simpang Jl. Aria Putra Raya (2 lajur) + Jl. Ciater + Jl. Suka Bakti I (1 lajur, dua arah).
- Suka Bakti I → Merpati II (1 lajur) = jalur pendek ke utara, ke simpang Boulevard UPJ (Bintaro).
- Jembatan Merpati Raya (status OSM: construction) ada tepat di timur simpang Boulevard UPJ.
- Jl. Suka Damai Raya (2 lajur) menghubungkan Merpati Raya sisi timur dengan Aria Putra.

## Bahasa
id

## Gaya animasi
mini-city (peta asli dari OSM)

## Durasi target
Bebas, mengikuti narasi (± 60 detik)

## Voice
<!-- .env -->

## Musik
<!-- tanpa musik -->

## Catatan tambahan
Rekomendasi adalah analisis berdasarkan peta, bukan data hitung lalu lintas resmi.
