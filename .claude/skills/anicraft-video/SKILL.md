---
name: anicraft-video
description: Build full-bleed 9:16 2D vector explainer animations in Anicraft (SVG layers, multi-scene timeline, micro-animations, synced TTS & subtitles) for reelcraft `anicraft` projects.
---

# Anicraft Video Workflow (`reelcraft`)

You are building an animated 9:16 (1080×1920, 30 fps) vector video inside `projects/{slug}/` using the Anicraft engine (`engines/anicraft/`).

## Deliverables (inside `projects/{slug}/` ONLY)

1. `brief.md` — concise topic brief, target duration (typically 45–60 s), visual mood, and **real source URLs** (`https://...`) for every fact, number, and claim.
2. `storyboard.json` — valid JSON matching:
   ```json
   {
     "title": "Judul Video",
     "style": "2d-flat",
     "fps": 30,
     "width": 1080,
     "height": 1920,
     "scenes": [
       {
         "id": "s01-hook",
         "duration": 8.0,
         "narration": "Kalimat narasi natural bahasa Indonesia untuk dibaca TTS.",
         "subtitles": [
           {"lines": ["Baris pertama maks 34 huruf", "baris kedua maks 34 huruf"], "share": 0.5},
           {"lines": ["Subtitle kedua di scene ini", "selaras dengan narasi."], "share": 0.5}
         ],
         "sfx": []
       }
     ]
   }
   ```
   - `narration` must start strong from second 0 (hook in the first sentence, 5–14 words).
   - Keep each subtitle line `<= 34` characters (2 lines max) so it never overflows the pill.
   - `subtitles[].share` values in a scene sum to `1.0` so subtitle timing scales automatically when Gemini TTS sets the real duration of each scene!
3. `build.py` — deterministic Python module exposing:
   ```python
   def build(ctx) -> None: ...
   ```
   where `ctx` is an `AnicraftBuildContext` (`scripts/builder.py`) providing:
   - `ctx.storyboard`: parsed `storyboard.json`
   - `ctx.assets_dir`: Path inside `projects/{slug}/assets/` where you write generated SVG files
   - `ctx.scene_duration(scene_id)`: returns real TTS duration from `timing.json` during `render`, or `storyboard` estimate during `stills`
   - `ctx.scene_audio(scene_id)`: Path to scene WAV file during `render` (or `None` during `stills`)
   - `ctx.builder`: `AnicraftBuilder` connected to Anicraft MCP (`new_document`, `begin_scene`, `import_svg`, `extend_scene`, `create_tweens`, `run_steps`, `fade_window_steps`, `pulse_alpha_steps`, `camera_zoom_steps`, `attach_scene_audio`)

## Style: `2d-flat` (2D Flat Fullscreen)

Always follow these visual standards for `2d-flat`:
- **Fullscreen 1080×1920 edge-to-edge world**: NEVER put the illustration inside a boxed frame or slide margin. The sky, buildings, ground, underground cutaway, or backdrop must fill the entire 1080×1920 canvas.
- **Vertical Safe-Zone Zoning**:
  - `y = 100..650`: Open sky / clean upper zone for floating header badge & translucent HUD pills (`kit.flat2d.floating_header`, `kit.flat2d.hud_pill`).
  - `y = 750..1550`: Main hero animation zone (vehicles, characters, diagrams, cross-sections, callouts).
  - `y = 1600..1756`: Floating bottom subtitle pill (`kit.flat2d.subtitle_pill`), safely above Reels/TikTok/Shorts UI.
  - Keep drifting clouds below HUD/title pills (`y >= 680`) so text stays 100% legible.
- **Pure Vector Icons Only**: Use `Avenir Next` font. NEVER put emoji (`⚡`, `🚆`, `✓`) or rare Unicode arrows (`↓`) inside `<text>` (they can render as missing-glyph boxes). Always draw icons as SVG `<path>`/`<polygon>` using `kit.flat2d` helpers.
- **Mandatory Micro-Animations (make every scene feel alive)**:
  - Include at least 3 micro-motions per scene: drifting layered clouds (`y >= 680`), gliding birds or twinkling stars, moving traffic/vehicles, pulsing electric/light glows, blinking beacons, scrolling speed streaks, staggered HUD pop-ins (`ease_out`), and gentle camera drift (`camera_zoom_steps(..., z0=100, z1=103.5)`).
- **Reuse `kit.flat2d`**: Import helpers from `kit.flat2d` (`save_svg`, `rect`, `circle`, `path`, `poly`, `text`, `grad`, `sun_orb`, `cloud_strip`, `birds_flock`, `stars_layer`, `skyline_layer`, `car_strip`, `floating_header`, `hud_pill`, `subtitle_pill`, `callout_box`, `ico_*`). Add custom topic-specific vector subjects right inside `projects/{slug}/build.py`.

## Workflow Steps (Stop at Approval Checkpoint)

1. Research facts via web search and write `projects/{slug}/brief.md` with source URLs.
2. Write `projects/{slug}/storyboard.json` and `projects/{slug}/build.py`.
3. Run `python scripts/cli.py validate {slug}`.
4. Run `python scripts/cli.py stills {slug}` and inspect `public/projects/{slug}/stills/contact-sheet.png` once.
5. Fix any visual defect (overlap, clipping, alignment, legibility) in one pass, then re-run `validate` and `stills`.
6. **STOP.** Never run `render`: the user approves stills in the dashboard first, then Gemini TTS and final render run automatically.

## Adding Future Styles

New Anicraft styles (e.g., `storybook`, `isometric`, `blueprint`) share the same `storyboard.json` + `build.py` + `AnicraftBuilder` contract and add their reusable SVG components under `anicraft-engine/kit/<style>.py`.
