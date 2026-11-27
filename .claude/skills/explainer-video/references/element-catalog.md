# Element catalog

Props schemas: `src/elements/schemas.ts`. Components: `src/elements/*.tsx`. `color` props take a palette key or CSS color.
`size` is `s | m | l | xl`. Icons (2D and 3D) come from `src/paper/icons.ts`:

`star heart check cross bulb coin clock person team house leaf tree cloud sun drop phone chat rocket bolt chart-up
chart-down warning globe book gift target lock bell cart money search shield trophy calendar planet boat arrow match balloon`


---

### title-card: headline on a paper card
Hook, chapter title, key term. Drops in and the words pop one by one.
`{ "title": "Gaji habis duluan?", "subtitle"?: "…", "kicker"?: "Tips Keuangan", "color"?: "paper", "size": "l" }`
Slot `top` above a visual, or `center` alone. Keep the title to ≤ 5 words.

### text-block: sentence on a note, with highlighter
A definition or rule. `emphasis` words get a marker stroke and display font.
`{ "text": "Konsistensi lebih penting dari intensitas.", "emphasis": ["konsistensi"], "size": "m", "align": "center" }`

### icon-pop: one big layered paper icon
A single concept ("idea", "time", "money"). `motion`: `pop` (default), `drop`, `float` (calm, continuous), `wiggle` (attention).
`{ "icon": "bulb", "label"?: "Ide besar", "color"?: "accent", "size": "l", "burst": true, "motion": "pop" }`

### icon-row: 2–4 icons in a row
Lists of things/benefits. Sync each to its word with `itemsAt`, otherwise they stagger by `stagger` s.
`{ "items": [{ "icon": "money", "label": "Uang" }, { "icon": "clock", "label": "Waktu" }], "itemsAt": ["text:uang", "text:waktu"] }`

### character: paper puppet person
Relatable moments, reactions, the "you" of the story. Slides up from below.
`pose`: `idle wave think point cheer shrug` · `expression`: `smile happy surprised worried neutral` ·
`hairStyle`: `short long bun hijab bald` (`hair` = hair/hijab color) · `skin`, `shirt`, `pants` colors · `flip` (face left) ·
`speech`: speech-bubble text.
`{ "pose": "shrug", "expression": "worried", "hairStyle": "hijab", "hair": "accent2", "speech"?: "Kok habis?" }`
Slot `lower` under a title, or two characters side by side with percent boxes (`{x:2,y:30,w:50,h:40}` / `{x:48,…}`).

### list-reveal: 1–5 rows
Steps, tips, checklists. `marker`: `check cross number dot`. Sync rows with `itemsAt`.
`{ "title"?: "3 langkah", "items": ["Catat", "Pisahkan", "Tabung"], "marker": "number", "itemsAt": ["text:catat", "text:pisahkan", "text:tabung"] }`
Items ≤ 4 words each.

### bar-chart: 1–6 paper bars
Proportions and comparisons with numbers. `highlight` = index of the bar in `accent`.
`{ "title"?: "Bagi gajimu", "bars": [{ "label": "Kebutuhan", "value": 50 }, …], "unit": "%", "highlight": 2, "max"?: 100 }`

### number-counter: big counting number
A striking statistic. Counts from `from` to `to` over `seconds`.
`{ "to": 12500, "from": 0, "prefix": "Rp", "suffix": "+", "decimals": 0, "label": "orang sudah coba", "seconds": 1.4 }`

### compare: two columns + VS badge
Before/after, wrong/right, A vs B. Left defaults to `accent2`, right to `accent`.
`{ "left": { "title": "Dari sisa", "icon": "cross", "points": ["Sering nol"] }, "right": { "title": "Di awal", "icon": "check", "points": ["Pasti terkumpul"] }, "vs": "VS" }`

### quote: quote card
A quote, proverb, or memorable line, with words popping in.
`{ "text": "…", "author"?: "…", "color"?: "paper" }`

### sticker: user-supplied image as a die-cut sticker
Logos, product shots, photos (transparent PNG works best). Put the file under `public/`, e.g. `public/assets/images/x.png`.
`{ "src": "assets/images/x.png", "border": true, "rotate": -3, "caption"?: "…" }`

### cta-end: call to action button
The last scene. The icon rings and the button pulses.
`{ "text": "Simpan & coba!", "sub"?: "Follow untuk tips lain", "icon": "bell" }`

---

## 3D elements (three.js)

### diorama-3d: layered paper world with a moving camera
Establishing shots, "big picture" moments, transitions between topics. Use in `mode: "3d"` scenes, `slot: "full"`, as the
**first** element; add a `title-card` in `top` on top of it if needed.
`world`: `hills` (nature, calm, home), `city` (work, economy, busy), `ocean` (journey, calm, global), `space` (future, ambition, big scale).
`camera`: `push-in` (default, focus), `orbit` (show depth), `rise` (reveal, hope), `pan` (journey).
`hero`: optional icon floating in front (`heroColor` sets its main color).
`{ "world": "hills", "hero": "coin", "camera": "push-in" }`

### object-3d: one extruded paper object
A hero object turning in 3D: product, symbol, reward. Transparent by default, so it sits on the 2D background and casts a soft
shadow. Works in 2D scenes in any slot (`upper` is typical).
`motion`: `swing` (default), `turn` (continuous spin), `float`, `flip` (spins in on entry).
`{ "icon": "coin", "motion": "flip", "scale": 1.1, "color"?: "accent", "backdrop": "none" }`
(`backdrop` = a color for an opaque paper sheet behind it instead of transparency.)

### city-3d: low-poly miniature city with a moving camera
The whole world of the `mini-city` style (works with other presets too). `mode: "3d"`, `slot: "full"`, first element.
The same `layout` string gives the same city in every scene, so the video feels like one continuous place.
World map (units ≈ 5 m, city spans ±40): **highway** along x at z=0, **avenue** along z at x=0, an **elevated rail**
from the west along the highway that bends north onto the avenue around `[-4, -3]`. Kampung blocks, mid-rises, towers,
parks; cars drive, the train runs on the rail.
- `shot`: `establish` (wide, 36°), `overhead` (map-like, 66°), `close` (detail, 30°), `street` (low, 12°)
- `move`: `drift` (default, slow), `push-in`, `pull-out`, `orbit`, `rise`, `pan` (to `focusTo`, default 12 units east), `still`
- `focus` `[x, z]` look-at point; `focusTo` to glide there; `yaw` camera angle in degrees (0 = from the south)
- `labels`: pinned callouts that follow the camera: `{ "text": "Jl. Gatot Subroto", "x": 1.6, "z": -14, "enterAt": "text:gatot" }`
  (optional `y` height, `lift` px of the leader line). Keep them within ~10 units of `focus` or they fall off screen.
- `marks`: glowing translucent boxes for a zone/building/plot: `{ "x": -12, "z": -12, "w": 6, "d": 6, "h": 4, "enterAt": "text:gedung" }`
- `traffic`, `train` (booleans), `trainSpeed` (0–1), `blur` (tilt-shift px, 0 = off)
- `density` (cars ×, 3 = jammed) and `trafficSpeed` (×, 0.1–0.3 = crawling) to show congestion vs. smooth flow
- `routes`: glowing lines that draw in along `[x, z]` points: `{ "path": [[-4.2, 19.8], …], "color": "#e5483b", "seconds": 2, "enterAt": "text:memutar" }`
  (red = problem, default yellow = solution, blue = second solution)
- `map`: **a real place.** `pnpm map <slug> --point name=lat,lon [--point …] [--radius 1100]` downloads the streets from
  OpenStreetMap into `public/projects/<slug>/map.json` (1 unit = 20 m, north = -z) and prints each point's and each main
  road's `[x, z]`. Use `"map": "projects/<slug>/map.json"` in every scene; take labels/focus/route points from that output
  or from the road polylines in map.json (roads under construction show as dirt with barriers). Houses are procedural.
  From OSM it also draws: **flyovers** (major/minor roads tagged bridge, with ramps, parapets and piers), **landmarks**
  (stations, mosques/churches, schools, malls, hospitals as small models, printed under "Landmarks"), and **railways**
  (KRL/MRT/LRT lines: ballast, sleepers, rails; long viaducts elevated; printed under "Railways"). The train runs on the
  longest railway and passes the rail point nearest `focus` mid-scene; the station model lines up with the track.
  `"train": false` hides the train in scenes where it distracts.
`{ "shot": "overhead", "move": "drift", "focus": [-6, -4], "labels": [{ "text": "Jalan Tol", "x": -12, "z": 1.8 }] }`

### evidence-board: pinned clues joined by red string
Investigation beats: 2–5 clue cards slap onto the board one by one, each pinned, and a red string stretches from the
previous pin to the new one. Best on `background: {"type": "cork"}` with style `vox-detective`. Use a tall slot such as
`{"x":4,"y":9,"w":92,"h":61}` so the cards don't crowd. `kind`: `photo` (polaroid with an icon), `clipping` (torn
newspaper headline), `note` (typed note, optional icon). Optional `stamp` (e.g. "TERBUKTI") lands at `stampAt`
(default: one stagger after the last card). Keep card text ≤ 4 words.
`{ "items": [{ "text": "Upah kota lebih tinggi", "icon": "money", "kind": "photo" }, { "text": "Lahan makin sempit", "kind": "clipping" }], "itemsAt": ["text:upah", "text:lahan"], "stamp": "BELUM TERJAWAB", "stampAt": "text:kita" }`

### mystery-set: an illustrated night place with a moving camera (dark-mystery)
The whole frame (`slot: "full"`, scene `background: {"type": "none"}`): a flat 2D place drawn in layers that the camera
moves at different speeds, with its own light, weather and one hero surface that shows the scene's clue.
Give **either** `set` (a place built for this scene: the normal case) **or** `place` (a ready one), plus `props`.
- `set`: the place the story is in, built from the kit. Positions are % of the frame.
  - `backdrop`: `sky` (outdoors; `stars` 0–80, `moon` [x, y]), `interior` (a wall), `void` (darkness); `tone` its color.
  - `horizon` (35–95, default 70): where the floor/ground starts; people stand on it. `ground` its color.
  - `light`: the one light that shapes the place: `{ x, y, kind, color, spread, flicker }`; `kind` `cone` (a beam from
    above down to the floor), `bulb` (a hanging bulb on a wire), `glow` (a soft source: a window, a fire, a sign, a screen),
    `none`. `spread` 5–100 = how wide it reaches.
  - `hero`: the surface `show` appears on, `{ x, y, w, h, surface: "paper" | "screen", rotate }`: a note on a door, a
    departure board, a gravestone plate, a phone screen. Required when the scene has a `show`.
  - `weather`: `none`, `rain`, `fog`, `dust` (default), `snow`, `embers` (sparks rising from a fire).
- `props` (≤ 10): the objects of this place, **drawn by you** as SVG: `{ svg, viewBox, x, y, w, depth, flicker, enterAt }`.
  - `svg`: inner markup only, in the `viewBox` (default `"0 0 100 100"`). Allowed: `g path rect circle ellipse polygon
    polyline line`; attributes `d x y width height rx ry cx cy r x1 y1 x2 y2 points transform fill stroke stroke-width
    stroke-linecap stroke-linejoin fill-rule opacity fill-opacity stroke-opacity`, double-quoted. No text, images or hex.
  - Colors are tokens only (that keeps every video in the theme): `night` (silhouettes, the darkest), `bg`, `paper`,
    `paper2`, `muted`, `accent` (red), `accent2` (teal), `accent3`/`highlight` (amber), `cream` (paper), `white`, `light`
    (the set's light), `ink` (the light text color); `a:b:t` mixes two (`"paper2:night:0.5"`); `fill="glow:<color>"` is a
    soft radial glow (lit windows, lamps, eyes in the dark).
  - Placement: `x`, `y` = top-left, `w` = width (% of the frame width); the height follows the viewBox's shape, so make the
    viewBox the shape of the object (`"0 0 100 4"` for a platform edge).
  - `depth`: parallax layer: 0.2–0.6 far (skyline, hills, far wall), 0.7–0.9 the place behind its floor (walls, poles),
    0.95 (default) standing on the floor behind the people (a booth, a road, a car), 1.05–1.5 foreground (a door frame,
    branches, a hanging bulb, a railing in front of everyone). A built set's floor sits at 0.95: below it, a prop is hidden
    where the floor is.
  - `motion`: `swing` (hangs from its top: a bulb, a sign), `sway` (bends from its base: a tree, reeds), `bob` (floats),
    `pulse` (breathes: glowing eyes, a ringing phone), `blink` (a broken neon), `spin` (a fan, a wheel), `slide` (crosses
    from `x` to `toX` from when it appears to the scene's end: a passing car with its headlights, a train). `speed` 0.2–3.
  - Draw like the theme: flat vector, few shapes, big dark silhouettes (`night`) against lighter planes, one or two lit
    accents; no outlines on everything, no gradients but `glow:`. 3–7 props make a place; 20–60 shapes in all.
  - `flicker: true` for a light that stutters; `enterAt` makes a prop appear on the word that names it.
- `fx` (≤ 4) on the place: `lightning` (flashes; silhouettes stand out against the sky; `at` times one strike, else
  every few seconds), `shafts` (rays of light through dust from the light), `wet` (the floor mirrors the light, with
  ripples), `static` (snow-noise on a `screen` hero: a dead channel), `glitch` (a VHS glitch for 8 frames, `at` the word
  that should jolt), `shadows` (long shadows of the people, away from the light).
- `grade`: `{ "color": <token>, "strength": 0–0.6 }`, a color cast over the scene: `accent2` cold, `highlight` sickly
  warm, `accent` alarm. `depthBlur: true` blurs the far layers like a shallow lens.
- `place` (ready sets, for when a plain one is enough): `room` (desk, glowing monitor = screen, window, wall of notes),
  `street` (night street, lamp, poster on the pole), `archive` (bookshelves, desk lamp, open book), `forest` (moon, pines,
  wooden sign), `board` (case board under a hanging lamp, centre sheet). `weather` defaults per place (street rain, forest
  fog, indoors dust in the light); `none` turns it off.
- `camera`: `push-in` / `pull-out` (toward `focus`, % of the frame; default the hero surface), `pan-left`, `pan-right`,
  `tilt-up` (the view climbs: a tower, a stairwell), `tilt-down` (it sinks: to the floor, into a well), `handheld` (a
  nervous hand-held shake: someone is filming, someone is following), `crash-zoom` (a sudden zoom onto `focus` at the
  start: the shock, the reveal), `drift` (default), `still`. Things at the frame edge leave it on a pan: keep who matters near the middle.
- `show`: what the hero surface shows: `text` (≤ 4 words; on a screen it glows, on paper it is typed ink), `icon`,
  `glyphs: true` (rune-like writing nobody can read yet), `type: true` (letters typed in, for screens), `enterAt`.
- `figures` (≤ 3): people rim-lit by the place's light, drawn like flat stock-vector characters (big head, T-shirt with
  short sleeves, trench coat or hoodie, straight trousers, flat shoes). `kind` `hood` / `detective` / `person`; `pose` `stand`, `point`,
  `walk` (seen from the side, from `x` to `toX` over the scene), `side` (standing in profile, facing right; `flip` faces
  left), `back` (seen from behind at a desk: `x` 20–30 in `room`); `size` (0.6 = far away), `enterAt`.
  `look`: `silhouette` (default; the unknown, the suspect, anyone the story keeps faceless; `eyes: true` gives two glowing
  dots) or `lit` (a character the viewer should recognise: a witness, a victim, the person a riddle is about), with
  `skin`, `hair`, `top`, `bottom` (palette keys or CSS colors, toned down to the night), `hairStyle` (`short`, `long`,
  `bun`, `hijab`, `bald`) and `expression` (`neutral`, `serious`, `worried`, `surprised`, `smile`).
- `marks` (≤ 4): red hand-drawn `circle` / `arrow` / `cross` at `x`,`y` (% of the frame), `r` (% of the frame width), drawn
  as the narration names the thing. Ready-place hero centres: street poster ≈ (65, 43.5), room screen ≈ (50, 43), board sheet ≈ (50, 37).
- `pins` (≤ 6): red pins joined by string in order, each with a handwritten `label` tag (≤ 2 words), synced with `enterAt`.
  Keep them at `y` ≤ 55 (the tag hangs below the pin and the camera pushes it down toward the captions) and below a top
  `clue` (`y` ≥ 30), and use `drift` or `push-in` rather than a pan so none leaves the frame.
A built set (an empty metro platform at 3 a.m.):
```json
{ "set": { "backdrop": "interior", "tone": "bg:night:0.3", "horizon": 72, "ground": "paper:night:0.6",
           "light": { "x": 50, "y": 8, "kind": "cone", "spread": 38, "color": "accent2:white:0.3", "flicker": true },
           "hero": { "x": 24, "y": 20, "w": 52, "h": 10, "surface": "screen" } },
  "camera": "push-in", "show": { "text": "KERETA TERAKHIR: 03:33", "type": true },
  "props": [
    { "svg": "<rect width=\"100\" height=\"4\" fill=\"paper:night:0.55\"/><rect width=\"100\" height=\"0.6\" fill=\"highlight:night:0.3\"/>", "viewBox": "0 0 100 4", "x": -10, "y": 70, "w": 120 },
    { "svg": "<rect width=\"30\" height=\"100\" fill=\"night\"/>", "viewBox": "0 0 30 100", "x": 2, "y": 0, "w": 18, "depth": 0.8 },
    { "svg": "<path d=\"M0,20 L60,0 L70,14 L10,34 Z\" fill=\"night\"/><circle cx=\"62\" cy=\"10\" r=\"12\" fill=\"glow:accent\"/>", "viewBox": "0 0 80 70", "x": 70, "y": 8, "w": 18, "depth": 1.1, "flicker": true }
  ] }
```
A ready place: `{ "place": "street", "camera": "push-in", "show": { "icon": "bug", "text": "3301" }, "figures": [{ "kind": "detective", "pose": "walk", "x": -12, "toX": 30 }] }`

### clue: a clue popping up over a set (dark-mystery)
Small, in a top box such as `{"x":6,"y":9,"w":88,"h":18}`, entering when the narration reaches it. `label` is a small
handwritten kicker ("Petunjuk 1"). `kind`:
- `note`: typed index card; `text` types in (`type: false` to show it at once); lines split with `\n` stay one line each.
- `polaroid`: photo of an `icon` with a handwritten caption, taped on.
- `redacted`: typed document where `[[secret]]` parts sit under black bars that lift at `revealAt` (use `type: false`).
- `magnifier`: hidden, blurred text that a lens sweeps over at `revealAt`, leaving it lit.
- `stamp`: a big rubber stamp, only for the ending or the answer ("TAK TERPECAHKAN").
`{ "kind": "redacted", "label": "Kata pemenang", "text": "Mereka [[aktivis privasi]].", "revealAt": "text:aktivis", "type": false }`

### headline: tag pill + bold line with highlighted words
Chapter titles and hooks over a 3D scene (no paper card). `highlight` words get a yellow box.
`{ "tag": "Masalah 1", "text": "Gak ada tempat buat tiang", "highlight": ["tiang"], "size": "m", "align": "left" }`
Slot `{ "x": 4, "y": 7, "w": 92, "h": 14 }` for a chapter line; `align: "center"`, `y: 10` for the hook / ending. Keep one
`size` (`m`) for the whole video: titles that jump between sizes read as a mistake, and `validate` rejects it.

### world-map: satellite map with flag-filled countries and a flying camera
The `geo-map` style's main visual (slot `full`, scene `background: {"type": "none"}`). Data comes from
`pnpm geo <slug> --bbox w,s,e,n --wide w,s,e,n --countries DNK,CHE,…` (NASA Blue Marble + Natural Earth + flag-icons;
country ids are Natural Earth ADM0_A3 codes); `map` points at its `geo.json`.
- Camera: `from` / `to` are `{ "fit": [ids], "pad": 0.15 }` (frame those countries between headline and captions) or
  `{ "center": [lon, lat], "span": degrees }`. It flies `from` → `to` at `moveAt` over `seconds`, zooming out mid-flight
  for long hops. Use `transitionOut: "cut"` and repeat the previous scene's `to` as `from` so the flight looks continuous.
- `countries`: filled with the flag (stretched to the country's box) or `fill` color, white outline, shadow. With
  `enterAt` they pop in on that word; without, they are already there (carry them over from the previous scene).
  `exitAt` fades one out (e.g. `0.3` at the start of a scene that focuses on one country).
- `pins`: `{ lon, lat, flag?: id, text?, enterAt? }`, a round flag badge and/or a dark label on a stem.
`{ "map": "projects/x/geo.json", "from": { "fit": ["DNK"] }, "to": { "fit": ["DNK", "SWE", "NOR"], "pad": 0.05 }, "countries": [{ "id": "DNK" }, { "id": "SWE", "enterAt": "text:Swedia" }], "pins": [{ "lon": 12.57, "lat": 55.68, "flag": "DNK", "text": "Kopenhagen" }] }`

### globe-map: 3D globe (MapLibre GL) with highlighted countries and a flying camera
`geo-map` style, for stories that span the world (slot `full`, scene `background: {"type": "none"}`). Data comes from
`pnpm geo <slug> --countries BRA,NGA,…` (Natural Earth ADM0_A3 codes); `map` points at its `countries.geojson`. Cities and
routes come from the same command (`--places`, `--route`, written to `places.json` next to it): **real coordinates from
OpenStreetMap / Wikidata, never typed in**. Imagery is NASA Blue Marble tiles fetched at render time (sharp up to about
country level; no city close-ups). The camera uses a narrow 8° field of view, so the globe looks like Earth from afar.
- Camera: `from` / `to` are `{ "fit": [refs], "pitch": 0–10, "bearing": 0 }` or `{ "center": [lon, lat], "zoom" }`.
  `fit` frames what the scene is about between headline and captions; refs are country ids, `"place:<name>"`,
  `"route:<id>"` (a single city is framed with at least 12° around it). `center` + `zoom` is only for the whole globe in
  the hook, zoom 2.5–2.7 (fills the frame width); `validate` rejects it as a `to` after the hook. Flies `from` → `to` at
  `moveAt` over `seconds`, pulling out mid-flight for long hops. Cut transitions; repeat the previous `to` as `from`.
- `countries`: `{ id, color: "accent3" | "#hex", opacity: 0.9, enterAt?, exitAt? }`, solid fill + white outline, pops in
  on `enterAt`; without it, already there (carry them over).
- `routes`: `{ id, color: "highlight", enterAt?, seconds: 2.5, reverse?, stops: [place names] }`. `id` from places.json
  (`--route`); the line grows from start to end over `seconds` from `enterAt`, with a dot at its head; each stop gets a
  dot once the line reaches it. `reverse` draws it from the other end. Without `enterAt` it is already drawn (carry
  it over to later scenes). Every route, journey, railway or flight story draws its route.
- `labels`: `{ text, at: id | "place:<name>", size: "s"|"m"|"l"|"xl" (default m), enterAt?, strikeAt?, exitAt? }`. A
  country id uses its label point; a place gets a dot with the name above it. Sizes 34/44/56/72 px stay under the
  headline. `strikeAt` draws a red X over the label ("old capital").
`{ "map": "projects/x/countries.geojson", "from": { "center": [20, 5], "zoom": 2.6 }, "to": { "fit": ["BRA"] }, "countries": [{ "id": "BRA", "color": "#f4a62a", "enterAt": "text:Brasil" }], "labels": [{ "text": "Rio", "at": "place:Rio de Janeiro", "strikeAt": "text:pindah" }] }`

### paper-set: a layered cut-paper diorama (paper-cut)
The stage of a paper-cut scene, `slot: "full"`, first element. Sheets of paper stacked back to front, each casting a
shadow on the one behind; the camera moves them at their depth (parallax) and every sheet sways a little.
- `sky`: token behind everything; `sun`: `{ x, y, kind: sun|moon, tone }` (%).
- `layers` (1–8, back to front): `{ kind, y, tone, depth, seed }`. Kinds: `hills`, `mountains`, `skyline` (buildings
  with lit windows), `trees` (a row on a grass strip), `clouds` (they drift), `waves` (they roll), `ground` (flat).
  `y` = top edge in % of the frame. Depth 0.2–0.4 far, 0.5–0.9 middle, 1 the stage, 1.1–1.4 foreground. Make far
  sheets lighter (`accent2:paper:0.4`) and near ones darker (`accent2:ink:0.2`): that is what reads as depth.
- `props`: objects drawn for this scene, same rules as mystery-set props (SVG shapes, token colors, `x y w` in %,
  `depth`, `motion` incl. `slide` with `toX` for a passing train or car). Put the story's subject here.
- `icons`: `{ icon, x, y, size, depth, color?, enterAt? }` catalog icons standing in the set.
- `camera`: `push-in`, `pull-out`, `pan-left`, `pan-right`, `tilt-up`, `tilt-down`, `drift` (default), `still`;
  `focus` [x, y] % where it goes.
Keep the lower third (y > 70%) calm: captions sit there.
`{ "sky": "accent2:paper:0.55", "sun": { "x": 72, "y": 14 }, "layers": [ { "kind": "clouds", "y": 22, "tone": "paper", "depth": 0.2 }, { "kind": "skyline", "y": 30, "tone": "accent2:paper:0.35", "depth": 0.35 }, { "kind": "skyline", "y": 40, "tone": "accent2", "depth": 0.6, "seed": 1 }, { "kind": "ground", "y": 62, "tone": "paper2", "depth": 1 }, { "kind": "trees", "y": 70, "tone": "accent2:ink:0.2", "depth": 1.3 } ], "props": [ { "svg": "<rect x=\"0\" y=\"0\" width=\"400\" height=\"40\" rx=\"10\" fill=\"accent\"/>", "viewBox": "0 0 400 60", "x": -30, "y": 55, "w": 110, "depth": 0.9, "motion": "slide", "toX": 40 } ], "camera": "push-in", "focus": [50, 58] }`

### custom: a scene you write for this video (any theme)
For the one or two key scenes the catalog can't draw (water rising, a machine working, a crowd forming). Everything
else stays catalog elements. Props: `scene` (file name without `.tsx`), `data` (texts and numbers the scene draws, so
narration changes stay in storyboard.json). No boil jitter: the scene owns its motion.
Write `projects/<slug>/scenes/<scene>.tsx`, default export, importing only from `src/custom/kit.ts`:
```tsx
import { type CustomScene, drift, interpolate, useStyle } from "../../../src/custom/kit";
const Flood: CustomScene = ({ t, box, data, seed }) => {
  const s = useStyle(); // palette of the preset: s.colors.paper, accent, accent2, ink…
  const water = interpolate(t, [0, 90], [box.h * 0.85, box.h * 0.45], { extrapolateRight: "clamp" });
  const d = drift(seed, t, 8); // slow wander, keeps still layers alive
  return (
    <svg width={box.w} height={box.h}>
      <rect x={380 + d.x} y={700 + d.y} width={320} height={260} fill={s.colors.accent} />
      <rect y={water} width={box.w} height={box.h - water} fill={s.colors.accent2} />
      <text x={box.w / 2} y={300} textAnchor="middle" fontSize={110} fill={s.colors.ink}>{String(data.label)}</text>
    </svg>
  );
};
export default Flood;
```
Rules: motion only from `t` (30 per second) via `interpolate`, `spring`, `drift`, `noise2D`, `random(seed)`; never
`Math.random`, `Date`, timers, CSS animations or `useFrame`. Colors from `useStyle()`, not hex, so the theme holds. In paper-cut, build from `<Paper>` / `<PaperIcon>` or put
`filter: paperFilter(s.colors.shadow, s.shadowDepth)` on your shapes, so they look cut, not flat vector. Keep
text out of the caption band (y 1360–1560 on the full frame). `pnpm validate` typechecks the scenes; read the stills.
`{ "type": "custom", "slot": "full", "props": { "scene": "flood", "data": { "label": "Banjir" } } }`

## Combination ideas
- Hook: `title-card` (top) + `character` (lower), or `number-counter` alone.
- Explain: `icon-row` / `list-reveal` / `bar-chart` with `itemsAt` synced to narration.
- Contrast: `compare`, or `character` with `speech`.
- Breather/establishing: `diorama-3d` + small `title-card`.
- End: `object-3d` (upper) + `cta-end` (lower) on `sunburst`.
