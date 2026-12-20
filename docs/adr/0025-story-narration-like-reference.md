# 0025. Narasi bercerita seperti channel acuan: kalimat panjang, bukan satu kalimat per gambar

Tanggal: 2026-12-20. Status: diterima. Mengubah ADR 0006 (naskah cerita) dan 0020 (hook).

## Konteks

Tiga Short terpopuler @fantasyy25 (tornado shelter 38 jt, jagung silase 26 jt, tebu giok putih
23 jt tayangan) dibaca transkripnya. Polanya sama: hook salah kaprah atau yang terlihat lalu
dibelokkan, jawaban satu kalimat, latar "kenapa" dari pengetahuan umum, cara dalam bentuk
kebiasaan ("mereka menggali..."), penutup taruhan atau manfaat. Kalimat 20-30 kata yang mengalir
melewati beberapa potongan gambar, sekitar 2,5 kata per detik.

Template lama menulis 11 kalimat 7-10 kata, satu per gambar, dengan peran APA & KENAPA, TAHAP,
TANTANGAN, HASIL, PENUTUP "rangkum caranya". Hasilnya terpotong-potong dan terdengar seperti
caption.

## Keputusan

- `ai/scripting.py`: peran jadi HOOK, JAWABAN, LATAR, CARA, PENUTUP; kalimat bebas melewati
  beberapa gambar; hook boleh menyebut yang terlihat; latar dari pengetahuan umum yang pasti benar
  boleh, angka, tempat, nama, dan merek tidak. `EXAMPLE` diganti contoh dengan bentuk acuan.
- `pipeline/steps/script.py`: jumlah kalimat `LINES` 7 (7,5 detik per kalimat), sedangkan footage
  cerita tetap `SHOTS` 11. Pin kalimat ke shot hanya membuka segmennya; `matching.windows` sudah
  membagi kalimat panjang ke beberapa slot menurut waktu suara, jadi edit, voice, dan QC tidak
  berubah (`SEGMENT_MAX` 28 menampung kalimat 14-23 kata).

## Akibat

- Naskah proyek lama tidak berubah; hanya yang ditulis ulang memakai bentuk baru.
- Belum dicoba dengan model sungguhan: kualitas diukur dengan membandingkan satu project dengan
  transkrip acuan.
