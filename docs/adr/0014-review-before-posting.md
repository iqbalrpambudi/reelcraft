# 0014. Tinjau: video Autopilot tayang setelah disetujui

Tanggal: 2026-11-22. Status: diterima. Mengubah ADR 0003 (Autopilot mengisi slot) dan ADR 0008
(explainer Autopilot langsung jalan sampai render).

## Konteks

PRODUCT.md: mesin memproduksi, pemilik mengkurasi, dan slot kosong lebih baik daripada video di
bawah standar. Sebelumnya Autopilot memberi slot ke setiap video yang selesai dirender. Keputusan
yang menunggu pemilik juga tersebar: stills di halaman project, pool di Jobs, dan kegagalan di
riwayat.

## Keputusan

1. `Project.approved_at` adalah persetujuan pemilik untuk render yang ia lihat. Persetujuan hanya
   berlaku bila tidak ada render yang lebih baru (`approved_at >= render.finished_at`), jadi render
   ulang otomatis butuh persetujuan baru, tanpa perlu kode yang menghapus persetujuan.
2. Pool Autopilot punya state baru, `review`: sudah dirender tetapi belum disetujui. Hanya `ready`
   (disetujui) yang mengisi slot. Pool tetap membatasi produksi, termasuk video yang menunggu
   tinjauan.
3. **Tolak dengan catatan** membuat ulang video dari step yang menghasilkan isinya:
   - Explainer: catatan menjadi revisi storyboard (`revision.txt`, sama dengan Revise).
   - Reel: catatan ditambahkan ke instruksi brief, lalu jalan ulang dari Script. Catatan itu
     tetap tersimpan, jadi run berikutnya juga mengikutinya.

   Run berjalan sejauh yang boleh: berhenti di stills untuk explainer manual, sampai render untuk
   Autopilot.
4. Halaman **Review** (dan `reelcraft review`) memuat semua yang menunggu keputusan:
   - video Autopilot siap tayang, dengan temuan QC major/minor;
   - stills explainer manual yang menunggu approve;
   - project yang gagal, dengan errornya dan tombol coba lagi.

   Project yang sedang berjalan tidak ditampilkan.
5. Explainer Autopilot tetap melewati approve stills. Titik kontrolnya pindah ke video jadi, karena
   suara Gemini murah dan pemilik menilai hasil akhir.

## Akibat

- Autopilot butuh pemilik yang meninjau. Tanpa tinjauan, slot kosong dan produksi berhenti saat
  pool penuh.
- Video manual tetap diposting dari halaman project (Unggah / Jadwalkan), tidak lewat Review.
