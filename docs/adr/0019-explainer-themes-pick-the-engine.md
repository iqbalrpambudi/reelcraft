# 0019. Explainer: tema 2D/3D, tema menentukan engine

Tanggal: 2026-11-27. Status: digantikan ADR 0020. Mengganti daftar gaya ADR 0016 dan `kind = "anicraft"` ADR 0017.

## Konteks

Ada tiga format (`reel`, `explainer`, `anicraft`), padahal `explainer` dan `anicraft` punya alur,
artefak, checkpoint, dan QC yang sama; bedanya hanya engine yang menggambar. Pemilik ingin dua
format saja: reel (footage asli yang disunting) dan explainer (video dibuat sendiri), dengan
pilihan jenis video (2D/3D) lalu tema.

## Keputusan

1. Format tinggal `reel` dan `explainer`. Migrasi data mengubah project dan niche `anicraft`
   menjadi `explainer`; tema `2d-flat` yang sudah tersimpan tetap memilih Anicraft.
2. Satu tabel tema di `pipeline/themes.py`. Setiap tema punya label, dimensi, engine, dan prompt
   untuk agent storyboard:

   | Tema | Label | Dimensi | Engine |
   |---|---|---|---|
   | `geo-map` | Geo map | 2D | Remotion |
   | `dark-mystery` | Dark explainer | 2D | Remotion |
   | `paper-cut` | Paper cut | 2D | Remotion (preset papercut lama dihidupkan lagi) |
   | `2d-flat` | 2D flat | 2D | Anicraft |
   | `globe` | Globe map | 3D | Remotion |
   | `mini-city` | Mini city | 3D | Remotion |

3. Tema disimpan di `Project.template` dan `Niche.style` seperti sebelumnya. `runner.steps_of`
   memilih tabel step Remotion atau Anicraft dari engine tema; nama step sama, jadi ganti tema
   cukup menulis ulang storyboard.
4. Engine tidak dipilih pengguna: tema sudah menentukannya, dan dashboard menampilkannya. Pilihan
   engine baru masuk akal kalau ada tema yang bisa digambar dua engine.
5. Gaya `auto` dihapus: engine harus diketahui sebelum storyboard. Template lama yang tidak dikenal
   (mis. `auto`) dibaca sebagai tema bawaan `geo-map`.
6. API `/explainer-styles` dan `/anicraft-styles` diganti `/explainer-themes` (daftar berurutan
   `key`, `label`, `dimension`, `engine`).

## Akibat

- Menambah tema: satu entri di `THEMES`, satu bagian di skill engine-nya.
- Autopilot tidak lagi memilih gaya sendiri; setiap niche explainer punya tema tetap.
