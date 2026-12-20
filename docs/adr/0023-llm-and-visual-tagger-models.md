# 0023. Dua model AI: LLM dan visual tagger, provider termasuk 9router

Tanggal: 2026-12-20. Status: diterima. Menggantikan ADR 0012 (satu model untuk semua tugas).

## Konteks

Satu `ai_model` memaksa naskah/penyutradaraan (teks) dan deskripsi scene + crop (gambar) memakai
model yang sama. Model teks terbaik tidak selalu punya vision, dan model vision murah cukup untuk
tagging ratusan frame. Selain itu 9router (gateway lokal kompatibel OpenAI) sudah dipakai untuk
mengganti-ganti langganan.

## Keputusan

1. Dua setting, keduanya `provider:model`: `llm_model` (cerita, naskah, arahan: step `script`) dan
   `vision_model` (visual tagger: step `tag` dan crop di `render`). `ai/models.py` menyediakan
   `llm_model()` dan `vision_model()` menggantikan `configured_model()`.
2. Provider: `9router` (OpenAI-compatible di `ninerouter_base_url`, default
   `http://localhost:20128/v1`, key opsional), `claude-code`, `antigravity`. Provider Gemini API dan
   OpenAI-compatible dihapus (setting `openai_*` ikut dihapus); `gemini_api_key` tetap, hanya untuk
   TTS, dan pindah ke grup Voice.
3. Model 9router dibaca dari `GET {base}/models`; picker visual tagger hanya menampilkan yang
   `capabilities.vision`. Provider CLI dianggap semuanya bisa membuka gambar.
4. Migrasi: `ai_model` tersimpan disalin ke kedua setting.
5. Settings AI dibagi menjadi section 9router, LLM, dan Visual tagger. Tiap section model punya
   tombol `Test AI connection` sendiri (`POST /settings/check-ai/{key}`), permintaan teks saja;
   kemampuan vision tidak diuji. Default kedua model: `claude-code:sonnet`.
