# Reelcraft

@CONTRIBUTING.md

- Fase awal: kerja lokal, squash merge lokal ke `main`, jangan push dan jangan rilis kecuali diminta.
- Jangan commit langsung ke `main`; buat branch dulu sesuai tabel di atas.
- Kode domain di `src/reelcraft/core` tidak boleh import `reelcraft.cli` / `reelcraft.api`.
- `make lint && make test` harus lulus sebelum push.
- `claude-video/` adalah engine video explainer (Node/Remotion), dipakai project `explainer`
  lewat subprocess (ADR 0008, 0009). Aturannya ada di `claude-video/CLAUDE.md`. Suara hanya Gemini
  dari reelcraft; gaya explainer cuma `geo-map`, `globe`, `dark-mystery`, `mini-city` (ADR 0016).

## Agent proyek (`.claude/agents/`)

Untuk video explainer, delegasikan ke agent sesuai tugas; jangan semua ke satu agent. Fakta tetap
wajib bersumber (lihat skill `explainer-video`), agent hanya membantu menyusun dan memeriksa.

| Tugas | Agent |
|---|---|
| Struktur cerita, hook, urutan petunjuk, reveal | Narratologist, Narrative Designer |
| Fakta sejarah / budaya di naskah | Historian, Anthropologist |
| Lokasi, rute, data peta | Geographer, Cartography Designer |
| Komposisi adegan, hierarki visual, ritme visual | Visual Storyteller |
| Ritme potongan, hook 2 detik, pacing pendek | Short-Video Editing Coach |
| Judul, deskripsi, tag, retensi (YouTube/Shorts) | Video Optimization Specialist |
| Prompt di `src/reelcraft/ai` | Prompt Engineer |
| Review diff sebelum merge | Code Reviewer |
