# Writing narration for explainer shorts

## Shape (30 s ≈ 70 words in Indonesian, ≈ 80 in English)
1. **Hook (0–3 s)**: a question, a surprising number, or a relatable pain. No greeting, no "di video ini…".
2. **Setup (1 scene)**: why it matters.
3. **Body (3–5 scenes)**: one idea per scene, concrete, with numbers/examples that can be drawn.
4. **Payoff (1 scene)**: the takeaway in one line.
5. **CTA (last scene)**: one action (save, follow, comment a word). Add `"hold": 0.5–1`.

Pacing: id ≈ 2.4 words/s, en ≈ 2.7 words/s. Scene = 6–16 words (3–7 s). Longer than ~20 words → split.

## Write for the ear and for the drawing
- Short sentences. One clause per scene where possible.
- Every scene should name something visual (a coin, a clock, a person, a chart) so an element can enter on that word.
- Put the key word late in the sentence so the visual lands on it: "...sisihkan tabungan di **awal**."

## TTS-friendly text (Gemini, one take)
The narration is also the caption, so it must read well *and* be spoken correctly:
- **Numbers**: write them as words when exact pronunciation matters ("lima puluh persen") or when a figure is ambiguous
  in Indonesian ("1.000" → "seribu"). Show the digits on screen with `number-counter`/`bar-chart` instead.
- **Abbreviations**: spell out or write how they are said ("BPJS" → "BPJS" is usually fine; "dll" → "dan lain-lain",
  "Rp" → "rupiah"). English terms in Indonesian narration are usually fine if common ("budget", "skill").
- **Punctuation** drives pauses and caption pages: commas = short pause and a new caption page; "?" lifts intonation.
- Avoid symbols (/, %, &, +) in narration; say them ("persen", "dan").
- If a word comes out wrong in the voice, respell it phonetically in that scene and run Voice again from the dashboard
  (the whole narration is one take, so every scene is voiced again).

## Indonesian tone
Conversational, "kamu" (not "Anda") unless the brief says formal. Particles like "kok", "sih", "lho" make it sound
native but use them sparingly (max 1–2 per video).

## Captions
Captions show 3 words per page by default (`captions.maxWords`), breaking at punctuation. Long words in uppercase
styles can wrap; if a caption page looks crowded in stills, set `"maxWords": 2`.
