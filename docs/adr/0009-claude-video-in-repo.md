# 0009. Engine claude-video tinggal di repo reelcraft

Tanggal: 2026-11-22. Status: digantikan ADR 0020.

## Konteks

Project explainer (ADR 0008) memanggil engine `claude-video` dari folder lain di disk, diatur
lewat setting `claude_video_home`. Dua repo berarti dua tempat untuk di-setup, dan perubahan
engine dan reelcraft tidak tercatat bersama. Engine belum punya riwayat git sendiri.

## Keputusan

1. Engine pindah ke `claude-video/` di root repo, sejajar dengan `web/`: paket Node sendiri
   (pnpm, Remotion), dengan `CLAUDE.md`, skill, dan plugin `/video:*` miliknya.
2. Tanpa setting atau env `CLAUDE_VIDEO_HOME`, reelcraft memakai folder itu. Wheel tidak
   membawanya; instalasi wheel tetap butuh setting.
3. Git hanya menyimpan sumber, storyboard contoh, dan aset kecil (bendera, SFX). Media hasil
   generate (`public/projects/`, `out/`, `.cache/`), project reelcraft (`projects/rc-*`),
   klip referensi (`example/`), dan `.env` tidak ikut.
4. `make setup` memasang dependensinya; `make lint` menjalankan typecheck-nya.

## Akibat

- Data peta dan audio contoh harus dibuat ulang setelah clone (`pnpm geo`, `pnpm map`,
  `pnpm tts`; TTS memakai kredit).
- Claude yang menulis storyboard ikut memuat `CLAUDE.md` root reelcraft (folder induk).
