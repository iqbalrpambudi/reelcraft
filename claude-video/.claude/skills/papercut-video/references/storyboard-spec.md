# storyboard.json reference

Schema source of truth: `src/schema/storyboard.ts` (zod). `pnpm validate <slug>` checks everything below.

## Top level
| field | type | default | notes |
|---|---|---|---|
| `slug` | string | (required) | must equal the folder name |
| `title` | string | (required) | |
| `language` | `"id"` \| `"en"` | (required) | sent to ElevenLabs; also formats numbers (12.500 vs 12,500) |
| `style` | preset name | `"kraft-warm"` | see style-presets.md |
| `styleOverrides` | object | `{}` | partial preset: `colors`, `fonts`, `grain`, `roughness`, `shadowDepth`, `step`, `boil`, `captionUppercase`, `three` |
| `voiceId` | string \| null | `null` | null → `ELEVENLABS_VOICE_ID` from `.env` |
| `voiceSettings` | object | `{}` | `stability`, `similarity_boost`, `style` (0–1), `speed` (0.7–1.2), `use_speaker_boost` |
| `music` | object \| null | `null` | `{ "file": "assets/music/x.mp3", "volume": 0.22, "duckTo": 0.35 }`; file lives in `public/`. It loops and ducks to `volume*duckTo` under narration |
| `captions` | object | `{enabled:true,maxWords:3}` | `uppercase` overrides the preset |
| `scenes` | Scene[] | (required) | in order |

## Scene
| field | type | default | notes |
|---|---|---|---|
| `id` | string | (required) | `s01-hook` style; unique; changing it re-generates that voice clip |
| `narration` | string | (required) | spoken text = caption text |
| `mode` | `"2d"` \| `"3d"` | `"2d"` | `3d`: no 2D background; put a `diorama-3d`/`object-3d` with `slot: "full"` first |
| `background` | object | `{type:"paper"}` | 2D only, see below |
| `elements` | Element[] | `[]` | drawn in order (later = on top) |
| `transitionOut` | transition | `"pop"` | into the next scene; ignored on the last scene |
| `sfx` | Sfx[] | `[]` | |
| `hold` | seconds 0–5 | `0` | extra time after the narration (e.g. let the CTA breathe) |
| `captions` | boolean | `true` | hide captions for this scene |

Scene length is automatic: `0.25 s lead-in + voice duration + 0.45 s tail + hold`. Before TTS exists it is estimated from
word count (id ≈ 2.4 words/s, en ≈ 2.7 words/s).

## Element
```json
{ "type": "icon-pop", "slot": "center", "enterAt": "text:hemat", "exitAt": 3.5, "seed": 2, "props": { … } }
```
- `type`: see element-catalog.md. `props` are validated per type.
- `slot`: named area or `{ "x", "y", "w", "h" }` in **percent** of the 1080x1920 frame.

| slot | px box (x, y, w, h) | use for |
|---|---|---|
| `top` | 60, 190, 960, 540 | titles above a visual |
| `upper` | 60, 230, 960, 760 | main visual when a caption-sized thing sits below |
| `center` | 60, 400, 960, 880 | the main visual of the scene (default) |
| `lower` | 60, 820, 960, 500 | characters, secondary visual under a title |
| `bottom` | 60, 1000, 960, 320 | small labels/CTA |
| `full` | 0, 0, 1080, 1920 | 3D stages, full-bleed |

Captions occupy y ≈ 1370–1560; platform UI covers the bottom ~360 px and the right edge. Keep text out of both.

## Time refs (`enterAt`, `exitAt`, `sfx.at`, `itemsAt`)
| value | meaning |
|---|---|
| `2.5` | seconds from scene start |
| `"start"` | scene start (default) |
| `"end"` | scene end |
| `"transition"` | when the outgoing transition starts (good for whoosh SFX) |
| `"word:3"` | when the 3rd word (1-based) is spoken |
| `"text:hemat"` | when the first word containing "hemat" is spoken. **Preferred**: survives script edits. Multi-word: `"text:akhir bulan"` |

Unresolvable refs fall back to scene start with a warning.

## Backgrounds (2D scenes)
`{ "type": "paper" | "layers" | "sunburst" | "clouds" | "confetti" | "cork" | "none", "color"?: color, "accent"?: color }`
- `paper`: flat sheet (`color`, default palette `bg`)
- `layers`: torn hills along the bottom, slowly drifting (calm, story)
- `sunburst`: rotating rays (energy, reveals, CTA)
- `clouds`: drifting paper clouds (light, airy)
- `confetti`: falling paper scraps (celebration)
- `cork`: speckled cork board (investigation; default color cork brown, `color` overrides)

Colors anywhere accept a palette key (`bg paper paper2 ink muted accent accent2 accent3 highlight`) or CSS (`#ff6b35`).
Prefer palette keys so the style stays consistent.

## Transitions
| name | frames | feel |
|---|---|---|
| `cut` | 0 | hard cut |
| `pop` | 10 | quick crossfade + scale (default, within a topic) |
| `slide-stack` | 14 | new sheet slides up over the old one |
| `paper-fold` | 16 | old scene folds away toward the viewer |
| `tear` | 14 | new scene revealed behind a torn-paper edge |

## SFX
```json
{ "cue": "soft air whoosh", "at": "transition", "volume": 0.5 }
```
`cue` names a sound in the library, `public/assets/sfx/manifest.json` (the cache key, with `duration`); `validate` rejects
cues that are not there, so no new sounds get generated (that costs ElevenLabs credits). Library files peak at −12 dBFS
with a soft attack; volume 0.3–0.6 sits under the voice. **At most one SFX per scene**, on the moment that matters
(a camera flight, the key number); every scene having one clutters the voice. Cues: `soft air whoosh`, `soft tick`,
`small bright bell ding` (any style); `quick paper swipe whoosh`, `soft cardboard pop`, `paper tearing quickly`
(duration 1) only in papercut styles, never in `geo-map`.

## Full example
See `projects/demo/storyboard.json` (Indonesian, kraft-warm, 2D + 3D), `projects/example-2d/` (every 2D element,
bold-editorial) and `projects/example-3d/` (every 3D world, night-diorama).
