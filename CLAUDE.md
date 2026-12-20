# Reelcraft

@CONTRIBUTING.md

- Fase awal: kerja lokal, squash merge lokal ke `main`, jangan push dan jangan rilis kecuali diminta.
- Jangan commit langsung ke `main`; buat branch dulu sesuai tabel di atas.
- Kode domain di `backend/src/reelcraft/core` tidak boleh import `reelcraft.cli` / `reelcraft.api`.
- `make lint && make test` harus lulus sebelum push.
- Struktur: Python di `backend/`, dashboard di `frontend/`. Perintah `uv` dijalankan dari `backend/`;
  `make` dari root.
- Fokus produk: video short "proses" seperti @fantasyy25 / wise.fantasy, hanya jalur reel (ADR 0020).
  Tidak ada explainer atau engine render eksternal; posting hanya lewat eksis, default draft (ADR 0026).
- Gunakan mode caveman
- Saat disuruh commit: kelompokkan perubahan per kategori (feat/fix/refactor/docs/test/chore, scope = modul),
  satu commit per kategori, pesan Conventional Commits. Tanpa watermark Claude: jangan tambah
  `Co-Authored-By` atau `Generated with Claude Code` di commit maupun PR.

## Agent proyek (`.claude/agents/`)

Untuk naskah dan susunan video, delegasikan ke agent sesuai tugas; jangan semua ke satu agent.

| Tugas | Agent |
|---|---|
| Struktur cerita, hook, urutan, reveal | Narratologist |
| Komposisi adegan, ritme visual | Visual Storyteller |
| Ritme potongan, hook 2 detik, pacing pendek | Short-Video Editing Coach |
| Judul, deskripsi, tag, retensi | Video Optimization Specialist |
| Prompt di `backend/src/reelcraft/ai` | Prompt Engineer |
| Review diff sebelum merge | Code Reviewer |
