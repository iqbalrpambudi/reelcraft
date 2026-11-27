---
name: explainer-video
description: Produce a 9:16 animated explainer short with the Remotion engine in this repo (`engines/remotion/`) (Remotion + three.js + a Gemini voice-over from reelcraft) in one of five themes: geo-map, dark-mystery and paper-cut (2D), globe and mini-city (3D). Use when the user gives an idea or narration script and wants a video, asks to make/edit/re-render a short in projects/<slug>/, or invokes /explainer-video. Covers script, storyboard JSON, preview stills, the approval checkpoint and the final render.
---

# Explainer video workflow

Run every `pnpm` command and every `projects/…` / `public/…` / `src/…` path below from `engines/remotion/` (the engine); this skill lives at the repo root in `.claude/skills/explainer-video/`.

You turn **an idea or script + a style** into `out/<slug>.mp4` (1080x1920, 30 fps, captions, voice-over, SFX, optional music).
Themes: 2D `geo-map`, `dark-mystery`, `paper-cut`; 3D `globe`, `mini-city` (one section each below). The `2d-flat`
theme is drawn by the Anicraft engine, not here. `night-diorama` is not offered.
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
3. Settle: **language** (`id` or `en`), **idea vs. full script**, **style**, **target length** (default 30 s), music file.
   Ask only for what is missing *and* cannot be defaulted. Defaults: `id`, 30 s, no music. Style when not given:
   countries/rankings → `geo-map`; far-apart places or routes → `globe`; riddles, mysteries, creepy cases →
   `dark-mystery`; one real street/neighbourhood → `mini-city`; anything else (how things work, lists, comparisons,
   numbers) → `paper-cut`.

## 1. Research
Before writing a word of narration, find the facts the story needs on the web (WebSearch/WebFetch, in this run).
- Every number, date, name, distance, duration and "first/longest/oldest" claim: open a source and note it in the
  brief under `## Sources` as `fact — URL — "sentence quoted from the page"`.
- Never write a fact or a source from memory. A claim you cannot source does not go in the video.
- Places and routes for the map themes are part of the research: note the countries, cities, points and route ids the
  Data step will fetch.

## 2. Script
Hook → body → a closing line that answers the hook (`references/script-writing.md`: hook in the first 2 s, one idea per
scene, CTA at the end).
- **Full script given** → keep the wording. You may only split it into scenes; fix nothing except obvious typos (say so).
- **Idea given** → write the narration from the research only: every claim in it must be in `## Sources`.

## 3. Data
Fetch the map data the theme needs, once, with everything from the research (details in the theme section below):
- `geo-map` / `globe`: `pnpm geo <slug> --countries … [--bbox … --wide …] [--places …] [--route …]`
- `mini-city`: `pnpm map <slug> --point name=lat,lon [--radius …]`
- `dark-mystery`, `paper-cut`: no data step.
Record the command in the brief. Run it again only if it failed.

## 4. Storyboard
Each style below has a **theme** (fixed: what makes every video recognisably this channel) and a **free** part (yours:
the scenes this story needs, composed fresh). Two videos in one style share the theme and nothing else: invent the
places, objects, framings and camera for this story. Never open another project's storyboard; the style's example only
shows the theme, don't reuse its scenes. Write `projects/<slug>/storyboard.json` (spec: `references/storyboard-spec.md`;
in `references/element-catalog.md` read only the elements of your style):
- 1 scene = 1 narration sentence/idea, ideally 3–7 s (6–16 words). 5–9 scenes for 30 s.
- Sync entrances to the words that name them with `"enterAt": "text:<word>"`.
- SFX: **at most one per scene**, only where it adds something (a camera flight, the key number), at volume 0.3–0.6.
  Library cues only: `soft air whoosh`, `soft tick`, `small bright bell ding`.
- Headline: **one `size` for every scene** (`m`); a hook is made big by its words, not by a bigger font.
- **Facts**: the storyboard adds none. Headlines, tags, labels and numbers on screen come from `## Sources` too.

### Mini-city style (3D city explainer)
When the style is `mini-city` (or the user asks for the 3D city / "kayak video LRT" look).
Theme (fixed):
- Every scene: `mode: "3d"`, first element `city-3d` (same `layout`), `transitionOut: "cut"`. No paper elements.
- Hook + ending: `headline` `align: "center"`, with the topic as `tag` (same `size` as every other scene).
- Each chapter ("Masalah 1", "Solusi 1", "Hasilnya") opens with a left-aligned `headline` tag + one short line; keep the
  same headline on the scenes of that chapter.
- Numbers ("148 meter") go in the headline `highlight`; the captions already highlight the spoken word.

Free (yours): the chapters this story has, which streets and corners each scene looks at, the camera (`shot`, `move`,
`yaw`, `focus` → `focusTo`), traffic (`density`, `trafficSpeed`, `train`), and what is drawn on the city: `labels`
synced with `enterAt: "text:<word>"`, `marks` for areas, `routes` for flows. Show, don't tell; 6–12 scenes per minute.
- **Real place given (address / coordinates)** → run `pnpm map <slug> --point …` first, read the printed road names and
  coordinates, and base the narration on that data (road names, lanes, one-ways, construction, flyovers, landmarks,
  railways and stations). Use landmark/station names as `labels`. When re-running `pnpm map` on an existing project, pass
  the same points and radius (they set the map centre, so all storyboard coordinates depend on them); record the exact
  command in the brief. Say in the brief which facts
  come from OSM and which are your analysis.

### Geo-map style (satellite map explainer)
When the style is `geo-map` (countries, flags, "negara mana…", rankings on a map). Theme: the satellite map, flags, one-word captions, the rules below. Free: which
countries and in what order, the camera's path, pins and how each scene frames its subject.
- Data step (3): `pnpm geo <slug> --bbox … --wide … --countries …` with every country the story touches (bbox = the region
  the camera visits; `--wide` a much larger box so whole-continent 9:16 views have no empty edges). Record the command in the brief.
- Every scene: `background: {"type": "none"}`, first element `world-map` (slot `full`), then a `headline` in slot `top`;
  `transitionOut: "cut"`. Each scene's `from` equals the previous scene's `to`, so the camera never jumps.
- Set `"captions": { "maxWords": 1 }`: the preset's `word` captions show one white word at a time.
- One country or group per scene; countries pop in on the word that names them; numbers/years go in the headline `tag`.
- Fact-check every claim (dates, "oldest", percentages) and note the sources in the brief.

### Paper-cut style (2D layered paper explainer)
When the theme is `paper-cut` (how things work, lists, comparisons, numbers, everyday science). Theme: a layered
cut-paper diorama, like a stop-motion paper set: sheets stacked in depth with shadows between them, the camera moving
through them. Stop-motion on twos.
- **Most scenes are a `paper-set`** (element-catalog.md): the place of the story (city, village, sea, station) built
  from layers, with the subject drawn as a prop or placed as an icon. Text cards are not the picture; they sit on it.
- On top of the set, at most one card: `title-card`/`headline` in `top`, or a `number-counter`, `icon-row`,
  `list-reveal`, `bar-chart`, `compare` or `character` in `upper`/`center` when the scene is about that number or list.
  A scene of cards only (no set) at most once or twice per video (a list, the CTA).
- Change the set between scenes (a new place, another camera move); keep its palette.
- Sets look richest in `kraft-warm` and `pastel-kids`. In `bold-editorial` and `vox-detective` `accent2` is near black:
  build their sets from `paper2`, `muted` and `accent3` mixes, black only for one foreground sheet.
- A key moment no element can draw: a `custom` scene built from `<Paper>` / `paperFilter` (element-catalog.md "custom").
- `"style"`: one of `kraft-warm` (warm, handmade; default), `pastel-kids` (playful, light topics), `bold-editorial`
  (news, finance, tech) or `vox-detective` (investigation; `evidence-board` on `background: cork`). Never `night-diorama`.
- 2D only: no `diorama-3d`, `object-3d`, `city-3d`, `globe-map` or `world-map` scenes.
- Scenes without a set: backgrounds `paper`, `layers`, `sunburst` or `clouds`.
- One idea per scene, one hero element; a `headline`/`title-card` on top only when the hero doesn't say it already.
- Overrides per `references/style-presets.md` ("Mapping a free-form style description").

### Globe-map style (3D globe explainer)
For world-spanning stories (countries far apart, "negara mana saja…", moves, routes), use `globe-map` instead of
`world-map`, style `geo-map`. Theme: the globe is the stage of every scene,
white headline on top, one-word captions, the rules below. Free: the country colors, labels, routes and stops, and the
camera's journey (angles, `bearing`, how close each scene goes).
- Data step (3): `pnpm geo <slug> --countries … --places … --route …` (no `--bbox`). **Every coordinate comes from there**:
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
When the style is `dark-mystery` (riddles, unsolved cases, creepy facts; flat vector explainer look, but dark).

Theme (fixed, every video):
- Night, flat 2D vector, the preset's palette only (the schema rejects other colors), one light source per place,
  silhouettes for the unknown, a moving camera, small clue popups, eerie not gory.
- Every scene is a `mystery-set` (`slot: "full"`, `background: {"type": "none"}`) showing a place, or a `custom`
  scene. **The picture tells the beat**: what happens is drawn (a prop, a person doing it, a mark on it), not written on
  a card. Most scenes carry no text but the captions.

Free (yours, new for every video): **the places and what is in them.** Build each place with `set` and draw its objects
as `props` (element-catalog.md "mystery-set"): where does *this* story happen? A metro platform, a motel corridor, a
lighthouse, a server room, a phone booth on a highway, a hospital ward, a cinema, a well, a radio studio, a train
compartment… Draw what makes it that place (3–7 props: the doorway, the payphone, the CCTV camera, the bunk beds), pick
its light (a cone from a tube light, a bulb, the glow of a screen or a fire), its weather and the camera move. Make it
alive and cinematic: props that move (a swinging bulb, a blinking neon, a car sliding past), an effect where it serves
the beat (`lightning` on the scare, `glitch` on the word that jolts, `static` on a dead screen, `shafts`/`wet`/`shadows`
for mood), a `grade` per mood, `depthBlur` for a close shot, and camera moves that fit (`handheld` when someone is
followed, `crash-zoom` on the reveal, `tilt-up` up a tower). The five
ready `place`s are a fallback, not the default: at most one scene per video may use one. Vary the framing: wide places,
close-ups of one object (a phone filling the frame, a door handle), a view from above, a view through a window.
- People (`figures`) are who the case is about: silhouettes for the unknown and the faceless (`eyes` only for the unknown
  one), `look: "lit"` with a face for someone the viewer should recognise and feel for. They act out the narration:
  `point` at the thing, `walk` across with `toX`, `back` at a desk or a screen, two facing each other (`flip`). Keep
  their feet inside x 12–88 % (never cut by the frame edge); a crowd is 3–5 figures at sizes 0.6–0.9 for depth.
- Screens and surfaces: a `hero` surface (`show`) or a drawn TV/monitor only where the story is about one, at most 2
  scenes per video and never two in a row. A story about a video is not a reason for a screen in every scene: show where
  it was made, who watched it, what was in it (drawn as the place itself).
- **Draw, don't reuse.** Your own props are the look of this video: 4–7 per set, each one specific to the story (the
  cassette tape with its label, the studio's mixing desk, the concert hall seats), with motion where it would move.
  For the 1–2 key moments (the hook, the reveal) write a `custom` scene from scratch (element-catalog.md "custom"):
  a close-up, a transformation, something no set can do. Its kit has `Figure` (the same people), `tone`/`mix`/`INK`
  (the palette) and `drift`.
- Keep the clue and the people between y 15 and 68 %: the captions sit at 71–81 %.
- Minimal text: big text only for the hook (`title-card`, size `m`) and the answer or ending (`clue` `stamp`). Small
  `clue` popups (typed `note`, `polaroid`, `redacted`, `magnifier`) only for a clue that is a quote, date or name the
  picture can't show: **at most 3 per video**, entering when the narration names it. Draw what is named: a `marks` circle on the poster when
  the poster is mentioned, a pin and string for each place, rune `glyphs` for an unreadable book.
- Story shape (theme): **hook** (title-card with `kicker` "Teka-teki #N" / "Kasus #N" over a set or a custom scene) →
  **clues**, one per scene, each shown in the picture (labelled "Petunjuk N" only when it is a popup) → for riddles a **"tebak dulu"
  pause** (`number-counter` from 5 to 0, `hold` ~1 s) → **reveal** (`clue` `stamp` or `redacted` lifting on the answer
  word) → **CTA** asking for comments (`cta-end` above the caption band, e.g. `{"x":5,"y":53,"w":90,"h":11}`).
- Colours carry meaning: `highlight`/`accent3` amber = clue, `accent` red = danger/wrong, `accent2` teal = answer/right.
- Never give the answer away before the reveal scene (not in titles, labels or the hook). Keep it eerie, not gory.

## 5. Verify: one pass (before showing the user)
```bash
pnpm validate <slug>                    # schema, element props, time refs, durations
pnpm props <slug> --estimate && pnpm stills <slug>   # estimated timing (no voice yet) → key frames + contact sheet
```
Fix every validation error and warning that matters. `pnpm validate` already enforces the rules a machine can check
(one headline size, at most one library SFX per scene, camera framing on the globe, sourced places/routes). Then read
`public/projects/<slug>/stills/contact-sheet.png` **once** and check, scene by scene:
- Text readable and inside the frame; nothing hidden under the caption band (y ≈ 1370–1560) or the bottom 360 px.
- Each scene reads in one second: a clear focal element, not cluttered, not empty.
- The subject fills the frame: the country/route/city the narration names takes most of the space between headline
  and captions, not a small spot on a far-away globe.
- Proportions: map labels smaller than the headline; the headline the same size in every scene; a highlighted word has
  air on both sides ("25 tahun", not "25tahun").
- Anything the narration describes moving or connecting (a route, a line, a flow) is drawn, and appears when it is named.
- Style consistent; colors from the palette; no red error boxes (= invalid element props).
- Every scene looks like its own place or shot (dark-mystery: built `set`s with drawn `props`); no two alike.
- 3D scenes rendered (not blank) and the hero isn't covering titles.

Then re-check the claims: read the narration and the on-screen text against `## Sources`, line by line. A number,
date or name that differs from its quoted sentence, or has no source, is a defect: fix the narration or drop the claim.

Fix what is wrong in one round, re-run `pnpm validate`, and stop: the user sees fresh stills at the checkpoint and asks
for more with a revision. Don't loop on stills, don't open full-size stills or `--scene`/`--dense`/`--frames` unless the
contact sheet shows a red error box or a blank 3D scene.

## 6. CHECKPOINT: get approval (required)
Stop and show the user:
- the narration, scene by scene (with estimated seconds from `pnpm validate`)
- a one-line visual description per scene
- the contact sheet path: `public/projects/<slug>/stills/contact-sheet.png`
- the facts with their sources (from the brief)

Apply requested changes and repeat steps 2–6 as needed (research again when a change adds a claim).

## 7. Voice, real timing
Only reelcraft makes the voice (Approve in the dashboard): one Gemini take for the whole narration, cut per scene in the
natural pauses (`timing.json` with `"gapless": true`), then a listening check after the render (pauses ≤ 0.6 s, SFX
under the voice, no clicks, −14 LUFS). The engine has no voice command; without `timing.json` timing is estimated.
If a word is mispronounced, rewrite that scene's narration phonetically (see script-writing.md) and run Voice again.

## 8. Render
```bash
pnpm render <slug>          # → out/<slug>.mp4, loudness-normalised to -14 LUFS, verified with ffprobe
```
(`pnpm render <slug> --draft` = half-res preview, ~1 min for 20 s.) Report the output path, duration, resolution and loudness
printed by the script. If any check fails (no audio, wrong size), fix it before reporting success.

## Edits after delivery
Change `storyboard.json` → `pnpm validate` → (Voice again in reelcraft if narration changed) → `pnpm props` → `pnpm stills` → `pnpm render`.
Never hand-edit `props.json` or `timing.json`; they are generated.

## When the library is missing something
If one scene needs a visual no element can do, write it as a `custom` scene in `projects/<slug>/scenes/`
(element-catalog.md "custom"): use it for the key moments only, keep the rest catalog. A reelcraft run stops there; outside
it, when the same visual will recur across videos, add a new element type instead (pattern in `references/papercut-motion.md`), register it,
document it in `element-catalog.md`, and verify it with stills. Prefer extending an existing element with a new prop when that is enough.
New icons go in `src/paper/icons.ts` (they work in 2D and 3D automatically).
