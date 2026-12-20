# 0016. Explainer: hanya Gemini, empat gaya, storyboard lebih cepat

Tanggal: 2026-11-25. Status: digantikan ADR 0020; daftar gaya diganti tema di ADR 0019. Melanjutkan ADR 0011 (suara explainer Gemini).

## Konteks

- Suara explainer sudah Gemini satu take (ADR 0011). Engine masih membawa `pnpm tts` / `pnpm sfx`
  (ElevenLabs), `.env` dan field `voiceId` / `voiceSettings` yang tidak dipakai lagi.
- QC render melaporkan SFX 1,4–3,9 dB di atas suara (`loud-sfx`) pada 3 dari 4 video. Diukur
  terpisah, SFX itu justru 10–21 dB di bawah suara: cek lama membandingkan puncak campuran 0,3 s
  setelah SFX mulai, dan SFX selalu jatuh pada kata yang diucapkan, jadi yang terukur adalah suku
  kata yang ditekan narator. Render ulang dengan SFX −6 dB memberi angka yang sama persis.
- Yang benar-benar dipakai hanya geo-map, globe, dark-mystery dan mini-city; preset papercut
  belum pernah lewat dashboard.
- Step storyboard makan 4–11 menit. Dari transcript agent: subagent 40–90 detik per run, loop
  self-critique (render stills, lihat, render lagi, `--scene`) 60–130 detik, `pnpm geo` diulang,
  lalu step stills merender stills yang sama sekali lagi.

## Keputusan

1. ElevenLabs dibuang dari engine: `scripts/tts.ts`, `scripts/sfx.ts`, `.env.example`, pemuatan
   `.env`, dan field suara di skema. Suara hanya dari step voice reelcraft. SFX hanya dari library.
2. `loud-sfx` dinilai sebelum campuran (`media.qc.loud_sfx`): puncak file SFX pada volumenya
   melawan persentil 95 klip suara narasi. Cek campuran dibuang; volume SFX tidak diubah.
3. Gaya yang ditawarkan: `auto`, `geo-map`, `globe`, `dark-mystery`, `mini-city`. `auto` memilih
   salah satu dari empat itu. Preset papercut tetap ada di kode engine tapi tidak ditawarkan.
4. Storyboard dipercepat:
   - agent Claude Code jalan tanpa subagent (`--disallowedTools Agent`);
   - self-critique satu putaran: stills sekali, contact sheet sekali, perbaiki sekali, akhiri dengan
     `validate`; `geo` / `map` sekali dengan semua data;
   - revisi hanya `validate`, stills hanya kalau masukan soal tampilan;
   - step stills tidak merender ulang bila contact sheet lebih baru dari storyboard.

## Akibat

- Pemeriksaan visual detail berpindah ke pengguna di checkpoint (stills segar) dan ke Revise.
- Project lama dengan `voiceId` tetap valid (field tak dikenal dibuang zod).
- Menghidupkan lagi preset papercut cukup dengan menambah kuncinya ke `engine.STYLES` dan SKILL.md.
