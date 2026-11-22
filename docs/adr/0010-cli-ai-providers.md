# 0010. Claude Code dan Antigravity CLI sebagai provider AI

Tanggal: 2026-11-22. Status: diterima. "Satu model per tugas" di poin 1 diganti satu model untuk
semua tugas (ADR 0012).

## Konteks

Model teks dan vision lewat API pihak ketiga (Gemini, OpenAI-compatible) sering kehabisan kuota
atau overload. Pengguna punya langganan di balik dua CLI lokal, `claude` (Claude Code) dan `agy`
(Antigravity CLI), yang bisa dipakai tanpa API key.

## Keputusan

1. Provider baru `claude-code` dan `antigravity`, format tetap `provider:model`
   (`claude-code:sonnet`, `antigravity:gemini-3.8-flash-medium`). Satu model per tugas; tidak
   ada rantai cadangan (pilihan pengguna). TTS tetap Gemini API karena CLI tidak bisa bicara.
2. CLI dibungkus sebagai `FunctionModel` pydantic-ai di `reelcraft.ai.cli`, jadi semua pemanggil
   (`Agent(..., output_type=...)`) tidak berubah. Satu request = satu panggilan `-p`.
3. Settings mendeteksi CLI yang terpasang dan modelnya (`agy models`; alias `opus/sonnet/haiku`
   untuk Claude), hanya untuk ditampilkan; pengaturan tidak diubah otomatis.

## Pengaman: AI tidak boleh mengubah kode dan harus tepat sasaran

- Provider CLI jalan sebagai generator, bukan agent: system prompt sendiri, cwd folder temp
  di luar repo (tanpa CLAUDE.md, skill, atau setting proyek), Claude dengan
  `--setting-sources ""` (tanpa hook/plugin pengguna; terbukti plugin ikut masuk tanpa flag
  ini) dan `--tools ""` untuk teks atau hanya `Read` di folder gambar; Antigravity dengan
  `--mode=plan --sandbox` dan gambar dibuka lewat `view_file` (perintah shell ditolak).
- Output wajib cocok dengan JSON schema dari `output_type` (`--json-schema`), lalu divalidasi
  ulang oleh pydantic-ai; bila tidak cocok, pesan validasinya dikirim balik (retry).
- Agent storyboard explainer (ADR 0008) tidak lagi memakai `acceptEdits`: Edit/Write hanya di
  `claude-video/projects/rc-<id>/`, perintah `pnpm` hanya untuk slug-nya. Setelah run,
  `git ls-files` dibandingkan: perubahan di luar folder itu (kecuali bendera dari `pnpm geo`)
  menggagalkan step dan dilaporkan; tidak ada yang di-revert otomatis.

## Akibat

- Tiap request memanggil proses CLI (sekitar 10–20 detik) dan memakai batas langganan, yang
  juga bisa habis; galat kuota tetap `QuotaExceeded`, overload/timeout tetap bisa di-retry.
- Daftar model Antigravity di-cache per proses server; login baru butuh restart server.
