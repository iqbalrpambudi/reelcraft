# 0018. Struktur repo: backend/, frontend/, engines/

Tanggal: 2026-11-27. Status: diterima. Mengubah lokasi folder dari ADR 0009 dan 0017.

## Konteks

Root repo berisi paket Python (`src/`, `tests/`, `pyproject.toml`), dashboard (`web/`), dan dua
engine render dengan nama yang tidak sejajar (`claude-video/` menurut alatnya, `anicraft-engine/`
menurut perannya). Engine ketiga atau tema baru akan menambah folder lagi di root.

## Keputusan

| Dulu | Sekarang |
|---|---|
| `src/reelcraft/`, `tests/`, `pyproject.toml`, `uv.lock`, `alembic.ini`, `.python-version` | `backend/` |
| `web/` | `frontend/` |
| `claude-video/` | `engines/remotion/` (paket npm `reelcraft-remotion`) |
| `anicraft-engine/` | `engines/anicraft/` |

- Nama paket tetap `reelcraft` (src layout di `backend/src/reelcraft/`): import, CLI, wheel, dan
  kontrak import-linter tidak berubah.
- Setting `claude_video_home` menjadi `remotion_home` (env `REMOTION_HOME`); `anicraft_engine_home`
  menjadi `anicraft_home` (env `ANICRAFT_HOME`). Nilai lama tidak dimigrasi.
- `make` tetap dijalankan dari root; `uv` dari `backend/`. Ruff memeriksa `backend/` dan
  `engines/anicraft/`; `engines/anicraft/ruff.toml` mewarisi aturan `backend/pyproject.toml`.
- Data tetap di luar repo (`~/.reelcraft`). Tidak ada Docker, worker terpisah, atau folder
  `storage/` di repo: aplikasi lokal untuk satu orang (ADR 0002, 0003).

## Akibat

- Wheel dan sdist dibangun dari `backend/` (`backend/dist/`), jadi engine tidak perlu dikecualikan.
- Kedua engine mencari skill di `<repo>/.claude/skills/` (dua level di atas folder engine).
- `node_modules/`, `out/`, dan media hasil generate ikut pindah bersama foldernya.
