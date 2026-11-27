# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is
A pipeline that turns an idea/script + a style into a 9:16 explainer short: Remotion (React) for 2D, three.js via
`@remotion/three` for 3D. The voice-over is made by reelcraft (one Gemini take, cut per scene into `timing.json`); SFX
come from the library in `public/assets/sfx/`. **To produce a video, follow the `explainer-video` skill**
(`.claude/skills/explainer-video/SKILL.md`); it has the step-by-step workflow and the approval checkpoint.

## Commands
Scripts run with `tsx` on Node (not bun: `@remotion/renderer` hangs under bun).
```bash
pnpm validate <slug>              # zod-validate projects/<slug>/storyboard.json, print scene table + warnings
pnpm props <slug> [--estimate]    # storyboard + timing.json + SFX manifest → public/projects/<slug>/props.json
pnpm stills <slug> [--dense] [--scene <id>] [--frames 10,200] [--scale 0.5]   # PNGs + contact-sheet.png
pnpm render <slug> [--draft]      # out/<slug>.mp4, loudnorm -14 LUFS, ffprobe report
pnpm map <slug> --point name=lat,lon [--radius 1100]   # OpenStreetMap streets → public/projects/<slug>/map.json (city-3d `map`)
pnpm geo <slug> --countries DNK,CHE [--bbox w,s,e,n --wide w,s,e,n --zoom 7]   # country shapes + flags → countries.geojson (globe-map `map`); with --bbox also a satellite basemap → geo.json (world-map `map`)
pnpm geo <slug> --countries … --places "Name=query;…" --route id=wikidata:Q…|relation:<id>|via:A;B   # + places.json: cities (Nominatim/Wikidata) and route lines (OSM) for globe-map labels/routes
pnpm studio                       # Remotion Studio (set the "slug" prop; REELCRAFT_SLUG=<slug> pnpm studio for its custom scenes)
bash scripts/setup.sh             # check node/pnpm/ffmpeg, pnpm install
pnpm typecheck                    # tsc --noEmit (TypeScript 7)
```
There is no unit test suite. Verify changes visually: `pnpm props <slug> && pnpm stills <slug>` and read the PNGs.
`projects/example-2d`, `projects/example-3d`, `projects/example-city` (mini-city) `projects/example-dark-mystery` (dark-mystery) `projects/example-mystery-kit` (dark-mystery built sets + drawn props) `projects/eropa-bendera-salib` (geo-map, world-map) and `projects/example-globe` (geo-map, globe-map; tiles need network) exercise every element and 3D world; use them as regression checks.

## Data flow
```
projects/<slug>/storyboard.json ─┐
public/projects/<slug>/timing.json (reelcraft voice) ─┼─ src/lib/resolve.ts (resolveProps) ─→ public/projects/<slug>/props.json
public/assets/sfx/manifest.json (library) ─┘                                              │
                         src/Root.tsx calculateMetadata fetches props.json by `slug` ←─┘ → duration + props
```
- `src/schema/storyboard.ts` (zod) is the storyboard contract; `src/elements/schemas.ts` holds per-element prop schemas.
  Both are pure (no React) so scripts and the bundle share them.
- `resolveProps` computes everything frame-based: scene `from`/`durationInFrames` (lead-in 0.25 s + voice + tail 0.45 s +
  `hold`; with a `gapless` timing.json — one take cut per scene by reelcraft — lead-in only before the first scene and
  tail only after the last), word timings in frames, element `enterFrame`/`exitFrame` from time refs (`"text:<word>"`, `"word:N"`, seconds,
  `"transition"`), SFX absolute frames, and narration intervals for music ducking. If a scene's narration no longer
  matches `timing.json`, it falls back to a word-count estimate and warns.
- Generated files (`props.json`, `timing.json`, `audio/`, `stills/`) are never edited by hand.

## Rendering architecture (src/)
- `Video.tsx`: one `<Sequence>` per scene, starting `ceil(inFrames/2)` before `scene.from`. Transitions straddle scene
  boundaries (half in each scene), so they never shift narration. `SceneShell` applies enter/exit transition styles;
  `SceneProvider.offset` makes `useSceneFrame()` read 0 at the real scene start.
- Captions (`captions/WordCaptions.tsx`), grain overlay and audio (`audio/AudioLayer.tsx`) are global layers over all scenes.
- **Stop-motion**: all animation reads `useSteppedSceneFrame()` / `stepFrame()` (preset `step`, default 2 = on twos), plus
  seeded `boil` jitter. Determinism matters: no `Math.random`, `Date.now`, or r3f `useFrame`; use `random(seed)` from remotion.
- **Paper look**: SVG filters in `paper/PaperDefs.tsx` (`#pc-paper` rough edge + grain, `#pc-icon` for icons) + `paperFilter()`
  drop-shadow chain. Building blocks: `Paper`, `PaperIcon`, `TornStrip` in `paper/Paper.tsx`.
- **Icons** (`paper/icons.ts`) are data: layered primitives in a 100x100 box, rendered as SVG in 2D and extruded per
  layer in 3D (`three/paper3d.ts` → `IconMesh`). Color roles map to the palette in `useIconColors` (swapped on dark presets).
- **Elements**: storyboard `type` → component via `elements/registry.tsx`, which places each element in its slot box (px on
  1080x1920), handles enter/exit and boil, and validates props (invalid props render a red error box, visible in stills).
- **3D**: `three/Stage.tsx` wraps `ThreeCanvas` with lights/shadows and a camera rig driven by props. Motion is computed
  outside the canvas from the scene frame. Rendering uses `gl: "angle"` (set in `scripts/remotion.ts` and `remotion.config.ts`).
- **Styles**: `styles/presets.ts` (palette, fonts, grain, roughness, shadow depth, step, boil, 3D lighting) +
  `styleOverrides`; fonts load via `@remotion/google-fonts` in `styles/fonts.ts`.

## Extending
Adding element types, icons, transitions, or presets is documented in
`.claude/skills/explainer-video/references/papercut-motion.md`. Always update `element-catalog.md` / `style-presets.md` with
the change so the workflow knows about it.
