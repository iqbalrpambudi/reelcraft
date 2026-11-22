# Style presets

Defined in `src/styles/presets.ts`. Pick one with `"style"`, then adjust with `"styleOverrides"`.

| preset | look | fonts | good for |
|---|---|---|---|
| `kraft-warm` | kraft paper bg, cream cards, orange / teal / mustard | Fredoka + Nunito | default; tips, finance, lifestyle, friendly explainers |
| `pastel-kids` | mint bg, pink / green / yellow | Baloo 2 + Nunito | kids, parenting, light/fun topics |
| `bold-editorial` | cream + black + hard red, uppercase captions | Archivo Black + Space Grotesk | news, tech, business, "facts" |
| `night-diorama` | navy layers, warm amber light, fog in 3D | Fredoka + Outfit | stories, mystery, sleep, space; best with 3D scenes |
| `mini-city` | low-poly 3D miniature city, cream ground, orange roofs, tilt-shift blur, smooth (no stop-motion), outlined captions | Plus Jakarta Sans | city/infrastructure/urban explainers ("kenapa jalan ini begini?"); every scene is `city-3d` (see SKILL.md "Mini-city style"); command `/video:3d-mini-city` |
| `dark-mystery` | illustrated 2D night places (`mystery-set`) with a moving camera, silhouettes, rain/fog/dust, clue popups (`clue`), outlined captions, drifting flashlight vignette (`spotlight`) | Outfit + Nunito (clues: Special Elite, Caveat) | riddles, mysteries, unsolved cases, creepy facts (see SKILL.md "Dark-mystery style"); command `/video:2d-dark-mystery` |
| `geo-map` | satellite map (NASA Blue Marble), countries filled with flags, flag pins, smooth camera flights, one-word white captions (`captionStyle: "word"`, use `captions.maxWords: 1`) | Plus Jakarta Sans | geography / country / flag explainers, rankings by country (see SKILL.md "Geo-map style"); command `/video:2d-geo-map`; for a 3D globe use element `globe-map` (SKILL.md "Globe-map style"), command `/video:3d-globe-map` |
| `vox-detective` | editorial investigation collage: newsprint bg, black ink, red evidence string, yellow highlighter, light vignette | DM Serif Display + Special Elite (typewriter) | investigations, "kenapa X terjadi?", social issues; pair with `evidence-board` on a `cork` background |

## Palette keys
`bg` (background), `paper` (cards), `paper2` (secondary sheets), `ink` (text), `muted` (secondary text), `accent`,
`accent2`, `accent3`, `highlight` + `highlightInk` (active caption word), `shadow` (rgba).

## Overrides
```json
"style": "kraft-warm",
"styleOverrides": {
  "colors": { "accent": "#2e7d32", "highlight": "#a5d6a7" },
  "fonts": { "display": "Baloo2" },
  "step": 1,
  "boil": 0,
  "captionUppercase": true
}
```
| key | range | effect |
|---|---|---|
| `fonts.display` / `fonts.body` | `Fredoka Baloo2 Nunito ArchivoBlack SpaceGrotesk PatrickHand Caveat DMSerifDisplay Bungee Outfit PlusJakartaSans SpecialElite` | headline / body fonts |
| `captionStyle` | `paper` / `outline` / `word` | captions on a paper card, bare white text with a dark outline, or `word`: smaller white outlined text with no highlight box (one word per page with `captions.maxWords: 1`) |
| `grain` | 0–0.5 | paper grain overlay strength |
| `spotlight` | 0–1 | dark flashlight vignette that drifts slowly (edge darkness); unset = soft static vignette |
| `roughness` | 0–10 | how torn the cut edges are (0 = clean vector) |
| `shadowDepth` | 0–40 | layer lift; higher = more 3D-looking paper |
| `step` | 1–4 | frames per drawing. 1 = smooth, **2 = stop-motion on twos (default)**, 3 = choppier, handmade |
| `boil` | 0–4 | px of hand-made jitter per drawing (0 = still) |
| `three` | `{ background, ambient, key, keyColor, fog }` | 3D lighting |

## Mapping a free-form style description
- "handmade / stop-motion / crafty" → `step: 2–3`, `boil: 0.8–1.2`, `roughness: 3–4`
- "clean / modern / corporate" → `bold-editorial` or `kraft-warm` with `roughness: 1`, `boil: 0`, `step: 1`, `grain: 0.08`
- "cute / playful" → `pastel-kids`, fonts `Baloo2`
- "dark / cinematic / moody" → `night-diorama`, more 3D scenes
- "flat vector explainer, dark / riddle / mystery / horror-lite" → `dark-mystery`
- "brand colors X, Y" → override `accent`/`accent2`/`highlight`; keep `bg`/`paper` light enough for `ink` text
  (check contrast in stills)
- "Vox / editorial / investigation / detective" → `vox-detective`, `evidence-board` scenes on `background: cork`
- "handwritten" → `fonts.display: "PatrickHand"` or `"Caveat"`

If the user wants a look that should be reused, add a new preset to `PRESETS` in `src/styles/presets.ts` (and this table)
instead of repeating overrides in every storyboard. To make it a `/video:<style>` command, copy `plugin/commands/3d-mini-city.md`
to `plugin/commands/<style>.md` and change the style name and its description (plus any style-specific rule, like `pnpm map`).
