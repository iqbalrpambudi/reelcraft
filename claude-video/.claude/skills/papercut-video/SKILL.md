---
name: papercut-video
description: Produce a 9:16 papercut/3D animated explainer short in this repo (Remotion + three.js + a voice-over). Use when the user gives an idea or narration script and an animation style and wants a video, asks to make/edit/re-render a short in projects/<slug>/, or invokes /papercut-video. Covers script, storyboard JSON, preview stills, the approval checkpoint, voice + SFX generation, and the final render.
---

# Papercut video workflow

You turn **an idea or script + a style** into `out/<slug>.mp4` (1080x1920, 30 fps, captions, voice-over, SFX, optional music).
The only creative file you write per video is `projects/<slug>/storyboard.json`; everything visual comes from the
component library in `src/`. Read `CLAUDE.md` for the architecture if you need to change code.

Reference files (read the ones you need, when you need them):
- `references/script-writing.md`: narration for shorts (hook, pacing, TTS-friendly text)
- `references/storyboard-spec.md`: every storyboard field, time refs, slots, transitions, backgrounds, SFX
- `references/element-catalog.md`: every element type, its props, and when to use it
- `references/style-presets.md`: presets and how to map a free-form style description to overrides
- `references/papercut-motion.md`: visual direction rules and how to add a new element type

## 0. Intake
1. Get the slug (lowercase, digits, dashes). If `projects/<slug>/` does not exist, copy `projects/_template/` there.
2. Read `projects/<slug>/brief.md`. If the user gave the brief in chat instead, write it into `brief.md` first so it is kept.
3. Settle: **language** (`id` or `en`), **idea vs. full script**, **style**, **target length** (default 30 s), voice, music file.
   Ask only for what is missing *and* cannot be defaulted. Defaults: `id`, `kraft-warm`, 30 s, `.env` voice, no music.

## 1. Script
- **Full script given** → keep the wording. You may only split it into scenes; fix nothing except obvious typos (say so).
- **Idea given** → write the narration following `references/script-writing.md` (hook in the first 2 s, one idea per scene, CTA at the end).

## 2. Storyboard
Write `projects/<slug>/storyboard.json` (spec: `references/storyboard-spec.md`):
- 1 scene = 1 narration sentence/idea, ideally 3–7 s (6–16 words). 5–9 scenes for 30 s.
- Pick elements from `references/element-catalog.md`. Vary them, and don't use the same element type in two consecutive scenes.
  Sync entrances to the words that name them with `"enterAt": "text:<word>"`.
- 3D: use `mode: "3d"` + `diorama-3d` (full slot, first element) for establishing/"world" moments, and `object-3d` for a hero object.
  1–2 3D scenes per 30 s is a good default unless the brief asks for more.
- Mix transitions (`pop` is the default; use `tear`/`paper-fold`/`slide-stack` at topic changes). The last scene uses `cut`.
- SFX: **at most one per scene**, only where it adds something (a camera flight, the key number), at volume 0.3–0.6.
  Use only cues in `public/assets/sfx/manifest.json` (`validate` rejects others; see storyboard-spec.md). Paper sounds
  belong to papercut styles only.
- Headline: **one `size` for every scene** (`m`); a hook is made big by its words, not by a bigger font.
- **Facts**: every number, year, distance, duration and "first/longest" claim is checked by opening a source with
  WebSearch/WebFetch in this run. The brief lists each fact with its URL and the sentence quoted from it. Never write a
  fact or a source from memory; drop a claim you cannot source.

Then run:
```bash
pnpm validate <slug>        # schema, element props, time refs, durations
pnpm props <slug>           # estimated timing (no voice yet)
pnpm stills <slug>          # key frames + contact sheet
```
Fix every validation error and warning that matters before going on.

### Mini-city style (3D city explainer)
When the style is `mini-city` (or the user asks for the 3D city / "kayak video LRT" look; reference: `example/*.mp4`),
start from `projects/example-city/storyboard.json` and keep its structure:
- Every scene: `mode: "3d"`, first element `city-3d` (same `layout`), `transitionOut: "cut"`. No paper elements.
- Hook + ending: `headline` `align: "center"`, with the topic as `tag` (same `size` as every other scene).
- Each chapter ("Masalah 1", "Solusi 1", "Hasilnya") opens with a left-aligned `headline` tag + one short line; keep the
  same headline on the scenes of that chapter.
- Show, don't tell: point at places with `labels` (synced with `enterAt: "text:<word>"`), mark areas with `marks`,
  vary `shot`/`move`/`focus` per scene (establish → overhead → close → street…). 6–12 scenes per minute.
- Numbers ("148 meter") go in the headline `highlight`; the captions already highlight the spoken word.
- **Real place given (address / coordinates)** → run `pnpm map <slug> --point …` first, read the printed road names and
  coordinates, and base the narration on that data (road names, lanes, one-ways, construction, flyovers, landmarks,
  railways and stations). Use landmark/station names as `labels`. When re-running `pnpm map` on an existing project, pass
  the same points and radius (they set the map centre, so all storyboard coordinates depend on them); record the exact
  command in the brief. Say in the brief which facts
  come from OSM and which are your analysis. Example: `projects/bukit-raya-macet/`.

### Geo-map style (satellite map explainer)
When the style is `geo-map` (countries, flags, "negara mana…", rankings on a map), start from
`projects/eropa-bendera-salib/storyboard.json`:
- First run `pnpm geo <slug> --bbox … --wide … --countries …` with every country the story touches (bbox = the region
  the camera visits; `--wide` a much larger box so whole-continent 9:16 views have no empty edges). Record the command in the brief.
- Every scene: `background: {"type": "none"}`, first element `world-map` (slot `full`), then a `headline` in slot `top`;
  `transitionOut: "cut"`. Each scene's `from` equals the previous scene's `to`, so the camera never jumps.
- Set `"captions": { "maxWords": 1 }`: the preset's `word` captions show one white word at a time.
- One country or group per scene; countries pop in on the word that names them; numbers/years go in the headline `tag`.
- Fact-check every claim (dates, "oldest", percentages) and note the sources in the brief.

### Globe-map style (3D globe explainer)
For world-spanning stories (countries far apart, "negara mana saja…", moves, routes), use `globe-map` instead of
`world-map`, style `geo-map`. Start from `projects/example-globe/storyboard.json`:
- First run `pnpm geo <slug> --countries … --places … --route …` (no `--bbox`). **Every coordinate comes from there**:
  cities via `--places "Moskow=Moscow, Russia;Vladivostok, Russia"` (OpenStreetMap + Wikidata), routes via
  `--route <id>=wikidata:Q…` (the real track from the OSM relation Wikidata links; find the Q-id with WebSearch) or
  `--route <id>=relation:<osm id>`; only when OSM has no relation, `--route <id>=via:Stop;Stop;…` with a stop list taken
  from a source you opened (it is drawn as great circles and marked approximate). Record the command, every source it
  printed (relation id, Wikidata id) and each route's `lengthKm` in the brief; if a spoken distance differs from
  `lengthKm` by more than 10%, say why in the brief (e.g. an approximate via-route).
- Every scene: `background: {"type": "none"}`, `globe-map` (slot `full`), then a `headline` in slot `top` with
  `"color": "#ffffff"` (it sits over the dark globe/space); `transitionOut: "cut"`; `from` = the previous scene's `to`.
- Set `"captions": { "maxWords": 1 }`. Hook: whole globe (`center` + `zoom` 2.5–2.7, so it fills the frame); after that
  every `to` is a `fit` on what the narration is about (country, `place:`, `route:`), `pitch` 0–10. Carry earlier
  countries and routes over; pop new ones in on the word that names them.
- **Routes, journeys, railways, flights: draw the line** with `routes` (it grows as it is named; `stops` mark the cities
  on the way). Highlighting the countries alone does not show where a route goes.
- Labels use `at: "place:<name>"` (a dot marks the city, the name sits above) or a country id; default size `m`.
- "Was X, now Y": label X (`strikeAt` its last spoken word draws a red cross), then label Y entering on its name.
- Tiles come from NASA GIBS at render time (network needed).

### Dark-mystery style (2D vector riddle / mystery)
When the style is `dark-mystery` (riddles, unsolved cases, creepy facts; flat vector explainer look, but dark), start from
`projects/example-dark-mystery/storyboard.json`:
- Tell it with pictures, not cards: every scene is a `mystery-set` (`slot: "full"`, `background: {"type": "none"}`) — a
  place, a light, a camera move, and the scene's clue on its hero surface (screen, poster, book, sign, board sheet). Pick
  the place the narration is in; a camera move per scene (`push-in` to the clue is the default beat; `pull-out` for an
  ending). People (`figures`) are who the case is about: silhouettes for the unknown and the faceless
  (`eyes` only for the unknown one), `look: "lit"` with a face for someone the viewer should recognise and feel for.
- Minimal text: big text only for the hook (`title-card`, size `m`) and the answer or ending (`clue` `stamp`). Everything
  else is a small `clue` popup (typed `note`, `polaroid`, `redacted`, `magnifier`), a `pins` tag or the hero surface's
  `show.text` (≤ 4 words), entering when the narration names it. Draw what is named: a `marks` circle on the poster when
  the poster is mentioned, a pin and string for each place, rune `glyphs` for an unreadable book.
- Story shape: **hook** (title-card with `kicker` "Teka-teki #N" / "Kasus #N" over a set with a figure) → **clues**, one
  per scene, each a `clue` popup labelled "Petunjuk 1/2/3" or a clue on the hero surface → for riddles a **"tebak dulu"
  pause** (`number-counter` from 5 to 0, `hold` ~1 s) → **reveal** (`clue` `stamp` or `redacted` lifting on the answer
  word) → **CTA** asking for comments (`cta-end` above the caption band, e.g. `{"x":5,"y":53,"w":90,"h":11}`).
- Colours carry meaning: `highlight`/`accent3` amber = clue, `accent` red = danger/wrong, `accent2` teal = answer/right.
- Never give the answer away before the reveal scene (not in titles, labels or the hook). Keep it eerie, not gory.

## 3. Self-critique (before showing the user)
`pnpm validate` already enforces the rules a machine can check (one headline size, at most one library SFX per scene,
camera framing on the globe, sourced places/routes). Then read `public/projects/<slug>/stills/contact-sheet.png`, and
full-size stills where something looks off. Check the micro details, scene by scene:
- Text readable and inside the frame; nothing hidden under the caption band (y ≈ 1370–1560) or the bottom 360 px.
- Each scene reads in one second: a clear focal element, not cluttered, not empty.
- The subject fills the frame: the country/route/city the narration names takes most of the space between headline
  and captions, not a small spot on a far-away globe.
- Proportions: map labels smaller than the headline; the headline the same size in every scene; a highlighted word has
  air on both sides ("25 tahun", not "25tahun").
- Anything the narration describes moving or connecting (a route, a line, a flow) is drawn, and appears when it is named.
- Style consistent; colors from the palette; no red error boxes (= invalid element props).
- 3D scenes rendered (not blank) and the hero isn't covering titles.
Fix, re-run `pnpm props` + `pnpm stills`, and repeat until it looks right. Use `pnpm stills <slug> --scene <id>` (3 frames of one scene) to check motion.

## 4. CHECKPOINT: get approval (required)
Stop and show the user:
- the narration, scene by scene (with estimated seconds from `pnpm validate`)
- a one-line visual description per scene
- the contact sheet path: `public/projects/<slug>/stills/contact-sheet.png`
- the facts with their sources (from the brief)

**Do not make the voice until the user approves.** From the reelcraft dashboard the voice is one Gemini take (Approve
runs it; nothing to do here). From the terminal, `pnpm tts` spends ElevenLabs credits: show `pnpm tts <slug> --dry`
first. Never run `pnpm sfx`: use library cues. Apply requested changes and repeat steps 2–4 as needed.

## 5. Voice, real timing
The reelcraft dashboard does this step itself: one Gemini take for the whole narration (one narrator's intonation),
cut per scene in the natural pauses (`timing.json` with `"gapless": true`), then a listening check after the render
(pauses ≤ 0.6 s, SFX under the voice, no clicks, −14 LUFS). From the terminal (ElevenLabs, after approval):
```bash
pnpm tts <slug>             # cached per scene: unchanged scenes cost nothing
pnpm props <slug>           # now with real voice timing
pnpm stills <slug>          # re-check: elements synced to words, nothing cut off
```
If a word is mispronounced, rewrite that scene's narration phonetically (see script-writing.md) and re-run `pnpm tts <slug>`.
Only that scene is regenerated.

## 6. Render
```bash
pnpm render <slug>          # → out/<slug>.mp4, loudness-normalised to -14 LUFS, verified with ffprobe
```
(`pnpm render <slug> --draft` = half-res preview, ~1 min for 20 s.) Report the output path, duration, resolution and loudness
printed by the script. If any check fails (no audio, wrong size), fix it before reporting success.

## Edits after delivery
Change `storyboard.json` → `pnpm validate` → (`pnpm tts` if narration changed) → `pnpm props` → `pnpm stills` → `pnpm render`.
Never hand-edit `props.json` or `timing.json`; they are generated.

## When the library is missing something
If a scene needs a visual no element can do, add a new element type (pattern in `references/papercut-motion.md`), register it,
document it in `element-catalog.md`, and verify it with stills. Prefer extending an existing element with a new prop when that is enough.
New icons go in `src/paper/icons.ts` (they work in 2D and 3D automatically).
