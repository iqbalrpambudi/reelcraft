# 0008. Project explainer: video animasi dari engine claude-video

Tanggal: 2026-11-22. Status: diterima. Poin 3 (Claude Code, `explainer_model`) diganti ADR 0012;
suara ElevenLabs di poin 4 diganti Gemini oleh ADR 0011.

## Konteks

Video explainer animasi (papercut, peta, globe 3D, kota mini) dibuat oleh repo terpisah
`claude-video` (Remotion, Node). Alurnya: Claude Code menulis brief dan storyboard dari topik,
lalu perintah `pnpm` merender stills, suara ElevenLabs (berbayar), dan video. Selama ini semua
dijalankan dari terminal. Pengguna ingin mengoperasikannya dari dashboard reelcraft, yang sudah
punya antrean job, log, publish YouTube/Facebook, dan Settings.

## Keputusan

1. `Project.kind`: `reel` (bawaan, dipotong dari footage) atau `explainer`. Runner memilih
   tabel step dari jenisnya (`runner.steps_of`); explainer punya `storyboard`, `stills`, `voice`,
   `render`. Gate QC hanya untuk reel.
2. reelcraft tidak memasukkan kode engine. Step memanggil CLI-nya sebagai subprocess di folder
   dari setting `claude_video_home` (atau env `CLAUDE_VIDEO_HOME`); slug engine `rc-<id[:8]>`.
   Hasil yang ditampilkan (storyboard, brief, stills, `render.mp4`) disalin ke folder project,
   jadi publish dan endpoint file tidak berubah.
3. Step `storyboard` menjalankan `claude -p` headless dengan alat dibatasi: boleh baca/tulis,
   web, dan `pnpm validate/props/stills/geo/map`; `pnpm tts/sfx/render` diblokir. `template`
   project berarti gaya visual (`STYLES`). Catatan revisi dari dashboard disimpan di
   `revision.txt` dan membuat Claude merevisi storyboard yang ada, bukan membuat ulang.
4. Persetujuan adalah batas biaya: Approve menyimpan hash storyboard yang dilihat pengguna;
   step `voice` menolak jalan bila storyboard engine tidak sama dengan hash itu. "Run" biasa
   atau revisi tidak bisa menghabiskan kredit ElevenLabs tanpa persetujuan ulang.
5. Pembatalan: subprocess berjalan di process group sendiri; watcher melapor progress tiap 2 s
   dan mematikan group bila pembatalan diminta, juga saat perintah tidak mengeluarkan output.

## Akibat

- Server reelcraft butuh `claude` dan `pnpm` di PATH, dan engine sudah di-setup.
- Satu explainer berjalan sebagai satu job di antrean yang sama dengan reel; render 2–5 menit.
- Persentase render tidak tampil live (engine menulisnya tanpa baris baru).
- Model storyboard diatur lewat setting `explainer_model` (bawaan `opus`), diteruskan sebagai
  `claude -p --model`.
- Autopilot bisa membuat explainer (`autopilot_kind: explainer`, gaya `autopilot_style`). Ide
  tetap dari model teks; tidak ada footage yang dicari. Project Autopilot dianggap disetujui:
  tidak ada orang yang meninjau, jadi kredit ElevenLabs terpakai otomatis dan `autopilot_pool`
  menjadi batas biayanya.
