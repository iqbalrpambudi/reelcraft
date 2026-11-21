# 0004. UI dashboard: Tailwind CSS v4 + daisyUI v5

- Status: diterima
- Tanggal: 2026-11-21

## Konteks

Dashboard web memakai satu `index.css` buatan sendiri (~400 baris) dengan kelas ad hoc per halaman (`.row`, `.list`, `.qc-major`, ...). Warna status, jarak, dan bentuk tombol tidak seragam antarhalaman, dan setiap panel baru menambah aturan CSS baru.

## Keputusan

- Tailwind CSS v4 (plugin `@tailwindcss/vite`) dengan daisyUI v5 sebagai sistem komponen. Semua gaya ditulis sebagai kelas di JSX; `index.css` hanya memuat plugin dan token tema.
- Dua tema bawaan, `light` (default) dan `dark` (mengikuti sistem). Token yang diubah hanya warna `primary` dan radius (`--radius-box`, `--radius-field`, `--radius-selector`), agar tampilan tetap bisa diganti dari satu tempat.
- Komponen daisyUI yang dipakai: `navbar`, `menu`, `card`, `list`/`list-row`, `badge`, `btn`, `join`, `input`/`select`/`textarea`/`checkbox`/`toggle`, `fieldset`, `alert`, `progress`, `stats`, `loading`, `breadcrumbs`.
- Warna status (antre, berjalan, selesai, gagal) dipetakan sekali di `STATUS_TONE` (`web/src/labels.ts`) dan dipakai step, job, posting, dan pool Autopilot.
- Hanya dua primitif layout milik sendiri di `web/src/ui.tsx`: `Card` (panel bertajuk dengan aksi) dan `Empty` (keadaan kosong). Selebihnya kelas daisyUI langsung.
- Layout: konten maksimal `max-w-5xl`, navbar lengket, panel berupa kartu di atas latar `base-200`; grid satu kolom di ponsel dan dua kolom di layar lebar untuk Jobs dan Settings.

## Konsekuensi

- Tiga dependency dev baru (`tailwindcss`, `@tailwindcss/vite`, `daisyui`); tidak ada runtime JS tambahan, CSS hasil build ~15 kB gzip.
- Panel baru cukup memakai kelas daisyUI dan `Card`, tanpa menambah CSS.
- Mengganti tema atau warna merek cukup di blok `@plugin 'daisyui/theme'` di `index.css`.
