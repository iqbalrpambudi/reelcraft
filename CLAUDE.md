# Reelcraft

@CONTRIBUTING.md

- Fase awal: kerja lokal, squash merge lokal ke `main`, jangan push dan jangan rilis kecuali diminta.
- Jangan commit langsung ke `main`; buat branch dulu sesuai tabel di atas.
- Kode domain di `backend/src/reelcraft/core` tidak boleh import `reelcraft.cli` / `reelcraft.api`.
- `make lint && make test` harus lulus sebelum push.
- Struktur: Python di `backend/`, dashboard di `frontend/`, engine render di `engines/` (ADR 0018).
  Perintah `uv` dijalankan dari `backend/`; `make` dari root.
- `engines/remotion/` adalah engine video explainer (Node/Remotion), dipakai project `explainer`
  lewat subprocess (ADR 0008, 0009). Aturannya ada di `engines/remotion/CLAUDE.md`. Suara hanya
  Gemini dari reelcraft.
- `engines/anicraft/` adalah engine animasi vektor 2D lewat `anicraft-cli mcp` (ADR 0017).
- Explainer memilih tema, tema menentukan engine (ADR 0019, `backend/src/reelcraft/pipeline/themes.py`):
  2D `geo-map`, `dark-mystery`, `paper-cut` (Remotion), `2d-flat` (Anicraft); 3D `globe`, `mini-city` (Remotion).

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
| Prompt di `backend/src/reelcraft/ai` | Prompt Engineer |
| Review diff sebelum merge | Code Reviewer |
