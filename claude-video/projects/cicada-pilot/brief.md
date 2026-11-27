# Brief: Misteri Internet Cicada 3301

## Ide atau naskah
Ide (dari dashboard): "penjelasan misteri internet cicada 3301" — bahasa Indonesia, target 60 detik, dari awal kemunculannya sampai kasusnya selesai/berhenti.

Naskah ditulis otomatis sesuai panduan `script-writing.md` dengan gaya penceritaan misteri yang padat (10 scene, ~55–58 detik):
1. Hook: satu gambar hitam putih yang memicu perburuan rahasia di seluruh dunia.
2. Awal mula: 4 Januari 2012, pesan misterius muncul di forum 4chan mencari "orang-orang sangat cerdas".
3. Babak digital: bukan lelucon — pemecahnya harus membongkar steganografi gambar, sandi kuno, hingga nomor telepon.
4. Dunia nyata: koordinat mengarah ke 14 lokasi fisik di berbagai negara (Warsawa, Paris, Seoul, Sydney, Seattle, dll.).
5. Dark web: poster bergambar serangga dengan kode QR di tiang jalan mengarahkan ke jaringan gelap Tor.
6. Tiga gelombang: muncul 3 kali berturut-turut tiap 4 Januari (2012, 2013, 2014).
7. Siapa di baliknya: publik menduga rekrutmen intelijen, sementara pemenang (Marcus Wanner) menyebut mereka aktivis privasi/anti-sensor.
8. Liber Primus: ronde 2014 meninggalkan kitab rune *Liber Primus*; lebih dari 50 halaman masih buntu sampai hari ini.
9. Akhir kasus: April 2017, Cicada merilis pesan bertanda tangan PGP resmi terakhir, lalu lenyap tanpa pernah memberi jawaban resmi.
10. CTA: ajak penonton menulis teori mereka di komentar.

## Bahasa
id

## Gaya animasi
`dark-mystery` (2D vector flat gelap di atas latar biru dongker `#12142a`, tepi tajam tanpa efek kertas sobek, gerak mulus, sorot lampu senter lembut, caption putih bergaris tepi, aksen warna bermakna: kuning/amber = petunjuk, merah = bahaya/buntu, hijau toska = terpecahkan/fakta). Dipilih karena paling cocok dengan tema misteri internet dan kriptografi gelap.

## Durasi target
60 detik (target aman 55–59 detik agar tidak melewati batas 60 detik di platform short)

## Voice
(default — diisi otomatis oleh dashboard saat Approve)

## Musik
(tanpa musik)

## Catatan tambahan
- Hanya menggunakan SFX bawaan perpustakaan non-kertas (`soft air whoosh`, `soft tick`, `small bright bell ding`), maksimal 1 SFX per scene dan hanya di momen kunci.
- Menghindari `headline` karena pil tag-nya berlatar putih dengan teks putih di preset `dark-mystery`; diganti dengan `title-card`, `quote`, `list-reveal`, dan `bar-chart` ber-judul yang kontrasnya tajam.
- Pada `evidence-board`, hanya memakai kartu `note` dan `clipping` (bukan `photo` yang berlatar putih) agar kontras teks tetap terbaca di palet gelap `dark-mystery`.

## Fakta & sumber (dicek via WebSearch pada 2026-11-22)
1. **Awal kemunculan: 4 Januari 2012 di forum 4chan (`/b/`), berupa gambar hitam-putih berisi pesan rahasia.**
   - Wikipedia (`https://en.wikipedia.org/wiki/Cicada_3301`): "January 4, 2012", pesan pembuka: *"Hello. We are looking for highly intelligent individuals. To find them, we have devised a test. There is a message hidden in this image."* ditandatangani `3301`.
2. **Teknik teka-teki 2012: steganografi gambar (OutGuess), sandi Caesar, kode buku, dan nomor telepon di Texas.**
   - Wikipedia (`Cicada 3301`) & arsip komunitas (GitHub / 60out): pemecahan awal menggunakan OutGuess, Caesar cipher, referensi *The Lady of Shalott*, lalu nomor telepon Texas yang memutar rekaman menuju koordinat fisik.
3. **14 lokasi fisik di dunia nyata dengan poster bergambar serangga & QR code menuju situs `.onion` (Tor).**
   - Arsip Cicada 3301 (GitHub / 60out): koordinat mengarah ke 14 lokasi fisik lintas benua termasuk Warsawa, Paris, Seoul, Sydney, dan Seattle, berupa poster dengan kode QR di tiang jalan yang mengarah ke jaringan Tor.
4. **Tiga gelombang tahunan: 4 Januari 2012, 4 Januari 2013, dan 4 Januari 2014.**
   - Wikipedia (`Cicada 3301`): ronde 1 dimulai 4 Januari 2012 di 4chan, ronde 2 pada 4 Januari 2013 di 4chan, dan ronde 3 pada 4 Januari 2014 via Twitter.
5. **Spekulasi intelijen vs pengakuan pemenang (Marcus Wanner).**
   - Rolling Stone — David Kushner (Januari 2015, *"Cicada: Solving the Web's Deepest Mystery"*) & Wikipedia: Marcus Wanner, salah satu pemecah ronde 2012, mengungkap pemenang diundang ke forum privat untuk mengembangkan perangkat lunak privasi, anonimitas, dan anti-sensor bergaya *cypherpunk*. Identitas resmi Cicada 3301 sendiri tidak pernah dikonfirmasi.
6. **Liber Primus (2014): kitab berbahasa rune Anglo-Saxon (*Gematria Primus*) yang sebagian besar halamannya masih belum terpecahkan.**
   - Uncovering Cicada Wiki (Fandom) & arsip GitHub: rilis digital asli terdiri dari 75 gambar halaman (kompilasi inti sering menyebut ~58–75 halaman tergantung cara hitung); sekitar 19 halaman awal berhasil diterjemahkan, sementara sekitar 56 halaman (lebih dari 50 halaman) masih belum terpecahkan hingga kini.
7. **Pesan resmi terakhir: April 2017, ditandatangani kunci OpenPGP `7A35090F`.**
   - Wikipedia (`Cicada 3301`): pesan terverifikasi PGP terakhir muncul pada April 2017 berisi peringatan *"Beware false paths. Always verify PGP signature from 7A35090F."* Setelah itu tidak ada lagi teka-teki atau pesan resmi terverifikasi dari Cicada 3301.
