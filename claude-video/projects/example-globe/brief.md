# Brief: Negara yang memindahkan ibu kotanya

## Ide atau naskah
Template globe-map (format "X pindah dari A ke B"): globe berputar → zoom ke tiap negara, negara diwarnai,
nama ibu kota lama dicoret X lalu diganti yang baru. Dipakai sebagai titik awal dan regression check.

## Bahasa
id

## Gaya animasi
geo-map + elemen `globe-map` (MapLibre GL 5, proyeksi globe).
Data peta: `pnpm geo example-globe --countries BRA,NGA,KAZ,MMR,IDN`

## Durasi target
30 detik

## Catatan tambahan
Fakta: Brasil Rio de Janeiro → Brasília (1960); Nigeria Lagos → Abuja (1991); Kazakhstan Almaty → Astana (1997);
Myanmar Yangon → Naypyidaw (2005). Indonesia sedang membangun Nusantara (IKN, Kalimantan Timur).
