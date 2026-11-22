// Props schema for every element type. Pure zod (no React) so scripts/validate.ts can use it.
// Adding an element: add its schema here, its component in this folder, and register both in registry.tsx.
import { z } from "zod";
import { TimeRef } from "../schema/storyboard";
import { CAMERA_MOVES, CLUE_KINDS, EXPRESSIONS, FIGURE_KINDS, FIGURE_LOOKS, FIGURE_POSES, HAIR_STYLES, MARK_KINDS, PLACE_NAMES, WEATHERS } from "../mystery/names";
import { ICON_NAMES } from "../paper/icons";

const Icon = z.string().refine((v) => ICON_NAMES.includes(v), {
  message: `Unknown icon. Available: ${ICON_NAMES.join(", ")}`,
});
/** Palette key (accent, accent2, accent3, paper, paper2, ink, muted, bg, highlight) or CSS color. */
const Color = z.string();
const Size = z.enum(["s", "m", "l", "xl"]);
/** world-map camera: frame some countries (country ids from geo.json), or a center [lon, lat] + degrees of longitude across the frame. */
const GeoView = z.union([
  z.object({ fit: z.array(z.string()).min(1), pad: z.number().min(0).max(2).default(0.15) }),
  z.object({ center: z.tuple([z.number(), z.number()]), span: z.number().positive() }),
]);
/** globe-map camera: frame what the scene is about (country ids, `place:<name>`, `route:<id>`), or a center [lon, lat] +
 *  map zoom for the whole globe (2.5–2.7 fills the frame width). Pitch stays low: it skews the globe. */
const GlobeView = z.union([
  z.object({ fit: z.array(z.string()).min(1), pitch: z.number().min(0).max(10).default(0), bearing: z.number().default(0) }),
  z.object({ center: z.tuple([z.number(), z.number()]), zoom: z.number().min(0).max(12), pitch: z.number().min(0).max(10).default(0), bearing: z.number().default(0) }),
]);

export const ELEMENT_SCHEMAS = {
  "title-card": z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    kicker: z.string().optional(),
    color: Color.optional(),
    size: Size.default("l"),
  }),
  "text-block": z.object({
    text: z.string(),
    /** Words to mark with a highlighter stroke. */
    emphasis: z.array(z.string()).default([]),
    color: Color.optional(),
    size: Size.default("m"),
    align: z.enum(["left", "center"]).default("center"),
  }),
  "icon-pop": z.object({
    icon: Icon,
    label: z.string().optional(),
    color: Color.optional(),
    size: Size.default("l"),
    burst: z.boolean().default(true),
    motion: z.enum(["pop", "drop", "float", "wiggle"]).default("pop"),
  }),
  "icon-row": z.object({
    items: z.array(z.object({ icon: Icon, label: z.string().optional(), color: Color.optional() })).min(2).max(4),
    /** Seconds between items, or sync each item to the narration with itemsAt. */
    stagger: z.number().min(0).max(3).default(0.35),
    itemsAt: z.array(TimeRef).optional(),
  }),
  character: z.object({
    pose: z.enum(["idle", "wave", "think", "point", "cheer", "shrug"]).default("idle"),
    expression: z.enum(["smile", "happy", "surprised", "worried", "neutral"]).default("smile"),
    skin: Color.default("#e7b48c"),
    shirt: Color.default("accent"),
    pants: Color.default("ink"),
    hair: Color.default("#3a2a1f"),
    hairStyle: z.enum(["short", "long", "bun", "hijab", "bald"]).default("short"),
    flip: z.boolean().default(false),
    /** Optional speech bubble text. */
    speech: z.string().optional(),
  }),
  "list-reveal": z.object({
    title: z.string().optional(),
    items: z.array(z.string()).min(1).max(5),
    marker: z.enum(["check", "number", "dot", "cross"]).default("check"),
    stagger: z.number().min(0).max(3).default(0.6),
    itemsAt: z.array(TimeRef).optional(),
  }),
  "bar-chart": z.object({
    title: z.string().optional(),
    bars: z.array(z.object({ label: z.string(), value: z.number(), color: Color.optional() })).min(1).max(6),
    unit: z.string().default(""),
    max: z.number().optional(),
    highlight: z.number().int().optional(),
  }),
  "number-counter": z.object({
    to: z.number(),
    from: z.number().default(0),
    prefix: z.string().default(""),
    suffix: z.string().default(""),
    decimals: z.number().int().min(0).max(3).default(0),
    label: z.string().optional(),
    seconds: z.number().min(0.2).max(6).default(1.4),
    color: Color.optional(),
  }),
  compare: z.object({
    left: z.object({ title: z.string(), icon: Icon.optional(), points: z.array(z.string()).max(4).default([]), color: Color.optional() }),
    right: z.object({ title: z.string(), icon: Icon.optional(), points: z.array(z.string()).max(4).default([]), color: Color.optional() }),
    vs: z.string().default("VS"),
  }),
  quote: z.object({
    text: z.string(),
    author: z.string().optional(),
    color: Color.optional(),
  }),
  sticker: z.object({
    /** Image under public/, ideally a transparent PNG. */
    src: z.string(),
    border: z.boolean().default(true),
    rotate: z.number().default(-3),
    caption: z.string().optional(),
  }),
  "cta-end": z.object({
    text: z.string(),
    sub: z.string().optional(),
    icon: Icon.default("bell"),
  }),
  "diorama-3d": z.object({
    world: z.enum(["hills", "city", "ocean", "space"]).default("hills"),
    hero: Icon.optional(),
    heroColor: Color.optional(),
    camera: z.enum(["push-in", "orbit", "rise", "pan"]).default("push-in"),
  }),
  "object-3d": z.object({
    icon: Icon,
    color: Color.optional(),
    motion: z.enum(["swing", "turn", "float", "flip"]).default("swing"),
    scale: z.number().min(0.3).max(2).default(1),
    /** "none" = transparent (sits on the scene background, only its shadow shows), or a color for a solid sheet. */
    backdrop: z.string().default("none"),
  }),
  "city-3d": z.object({
    /** Same layout string = same city in every scene. */
    layout: z.string().default("city"),
    /** Real street map from `pnpm map <slug>`, path under public/ (e.g. "projects/<slug>/map.json"). Replaces the generic city. */
    map: z.string().optional(),
    shot: z.enum(["establish", "overhead", "close", "street"]).default("establish"),
    move: z.enum(["drift", "push-in", "pull-out", "orbit", "rise", "pan", "still"]).default("drift"),
    /** Point the camera looks at, [x, z] in world units (city spans ±40; highway z=0, avenue x=0, rail bend ≈ [-4, -3]). */
    focus: z.tuple([z.number(), z.number()]).default([0, 0]),
    /** Camera glides from focus to focusTo over the scene. */
    focusTo: z.tuple([z.number(), z.number()]).optional(),
    /** Compass angle of the camera around the focus, degrees. */
    yaw: z.number().default(30),
    traffic: z.boolean().default(true),
    /** Cars per lane multiplier (3 = jammed) and speed multiplier (0.15 = crawling). */
    density: z.number().min(0.1).max(4).default(1),
    trafficSpeed: z.number().min(0).max(3).default(1),
    /** Glowing route lines drawn over the roads, [x, z] points; they draw in over `seconds`. */
    routes: z
      .array(z.object({ path: z.array(z.tuple([z.number(), z.number()])).min(2), color: Color.optional(), seconds: z.number().min(0.1).default(1.4), enterAt: TimeRef.optional() }))
      .max(6)
      .default([]),
    train: z.boolean().default(true),
    trainSpeed: z.number().min(0).max(1).default(0.18),
    /** Tilt-shift blur at the top/bottom edges in px (0 = off). */
    blur: z.number().min(0).max(30).default(10),
    /** Pinned labels that follow the camera. */
    labels: z
      .array(z.object({ text: z.string(), x: z.number(), z: z.number(), y: z.number().default(0), lift: z.number().default(90), enterAt: TimeRef.optional() }))
      .max(6)
      .default([]),
    /** Glowing translucent boxes that mark an area (a plot, a zone, a building). */
    marks: z
      .array(z.object({ x: z.number(), z: z.number(), w: z.number().default(4), d: z.number().default(4), h: z.number().default(3), color: Color.optional(), enterAt: TimeRef.optional() }))
      .max(6)
      .default([]),
  }),
  "evidence-board": z.object({
    /** Pinned clue cards, connected by red string in order. */
    items: z
      .array(z.object({ text: z.string(), icon: Icon.optional(), kind: z.enum(["note", "photo", "clipping"]).default("note") }))
      .min(2)
      .max(5),
    /** Stamp slapped on the board after the last card, e.g. "TERBUKTI". */
    stamp: z.string().optional(),
    stagger: z.number().min(0).max(3).default(0.7),
    itemsAt: z.array(TimeRef).optional(),
    stampAt: TimeRef.optional(),
  }),
  "world-map": z.object({
    /** geo.json from `pnpm geo <slug>`, path under public/. */
    map: z.string(),
    /** Camera at the start; it flies to `to` at `moveAt`. Repeat the previous scene's `to` here so cuts are seamless. */
    from: GeoView,
    to: GeoView.optional(),
    moveAt: TimeRef.default("start"),
    seconds: z.number().min(0.2).max(10).default(1.8),
    /** Countries drawn on the map, filled with their flag (or a color). Without enterAt they are already there. */
    countries: z
      .array(z.object({ id: z.string(), fill: z.string().default("flag"), enterAt: TimeRef.optional(), exitAt: TimeRef.optional() }))
      .max(16)
      .default([]),
    /** Pins on a place: a round flag badge (`flag` = country id) and/or a text label. */
    pins: z
      .array(z.object({ lon: z.number(), lat: z.number(), flag: z.string().optional(), text: z.string().optional(), enterAt: TimeRef.optional() }))
      .max(8)
      .default([]),
  }),
  "globe-map": z.object({
    /** countries.geojson from `pnpm geo <slug> --countries …`, path under public/. */
    map: z.string(),
    /** Camera at the start; it flies to `to` at `moveAt`. Repeat the previous scene's `to` here so cuts are seamless. */
    from: GlobeView,
    to: GlobeView.optional(),
    moveAt: TimeRef.default("start"),
    seconds: z.number().min(0.2).max(10).default(2),
    /** Countries painted on the globe (they follow its curve). Without enterAt they are already there. */
    countries: z
      .array(z.object({ id: z.string(), color: Color.default("accent3"), opacity: z.number().min(0).max(1).default(0.9), enterAt: TimeRef.optional(), exitAt: TimeRef.optional() }))
      .max(24)
      .default([]),
    /** Lines drawn along the globe as the narration names them: `id` from places.json (`pnpm geo --route`). `stops` =
     *  place names marked with a dot on the way. */
    routes: z
      .array(
        z.object({
          id: z.string(),
          color: Color.default("highlight"),
          enterAt: TimeRef.optional(),
          seconds: z.number().min(0.3).max(10).default(2.5),
          reverse: z.boolean().default(false),
          stops: z.array(z.string()).default([]),
        }),
      )
      .max(4)
      .default([]),
    /** Outlined text pinned to a place: `at` = a country id (its label point) or `place:<name>` from places.json
     *  (`pnpm geo --places`), never coordinates typed in. `strikeAt` draws a red X over it. */
    labels: z
      .array(
        z.object({
          text: z.string(),
          at: z.string(),
          size: Size.default("m"),
          enterAt: TimeRef.optional(),
          strikeAt: TimeRef.optional(),
          exitAt: TimeRef.optional(),
        }),
      )
      .max(8)
      .default([]),
  }),
  /** dark-mystery: a night place drawn in layers, with a moving camera, weather, figures and what its hero surface shows. */
  "mystery-set": z.object({
    place: z.enum(PLACE_NAMES),
    /** push-in/pull-out toward `focus`, pan across the set, a slow drift, or still. */
    camera: z.enum(CAMERA_MOVES).default("drift"),
    /** Where the camera goes, % of the frame [x, y]. Default: the place's hero surface. */
    focus: z.tuple([z.number(), z.number()]).optional(),
    /** Default per place: street rain, forest fog, the indoor places dust in the light. */
    weather: z.enum(WEATHERS).optional(),
    /** What the hero surface shows: the screen (room), poster (street), book (archive), sign (forest), sheet (board). */
    show: z
      .object({
        text: z.string().optional(),
        icon: Icon.optional(),
        /** Rune-like marks: writing nobody can read yet. */
        glyphs: z.boolean().default(false),
        /** Type the text in, letter by letter. */
        type: z.boolean().default(false),
        enterAt: TimeRef.optional(),
      })
      .optional(),
    /** People with a rim light from the place's light: silhouettes, or lit characters with a face. x/toX in % of the
     *  frame width; `walk` goes from x to toX seen from the side. */
    figures: z
      .array(
        z.object({
          kind: z.enum(FIGURE_KINDS).default("hood"),
          pose: z.enum(FIGURE_POSES).default("stand"),
          look: z.enum(FIGURE_LOOKS).default("silhouette"),
          /** Lit look: palette keys or CSS colors (toned down to the night), hair and face. */
          skin: Color.default("#c68a62"),
          hair: Color.default("#231b16"),
          top: Color.default("paper2"),
          bottom: Color.default("#2a2d3a"),
          hairStyle: z.enum(HAIR_STYLES).default("short"),
          expression: z.enum(EXPRESSIONS).default("neutral"),
          x: z.number().min(-30).max(130),
          toX: z.number().min(-30).max(130).optional(),
          size: z.number().min(0.4).max(2).default(1),
          flip: z.boolean().default(false),
          /** Two small glowing eyes. */
          eyes: z.boolean().default(false),
          enterAt: TimeRef.optional(),
        }),
      )
      .max(3)
      .default([]),
    /** Red marks drawn by hand at a point (% of the frame), r in % of the frame width. */
    marks: z
      .array(z.object({ kind: z.enum(MARK_KINDS).default("circle"), x: z.number(), y: z.number(), r: z.number().min(2).max(40).default(9), enterAt: TimeRef.optional() }))
      .max(4)
      .default([]),
    /** Red pins (% of the frame) joined by string in order, each with an optional handwritten tag. */
    pins: z
      .array(z.object({ x: z.number(), y: z.number(), label: z.string().optional(), enterAt: TimeRef.optional() }))
      .max(6)
      .default([]),
  }),
  /** dark-mystery: a clue popping up over a set. `[[secret]]` parts of a redacted text are covered until revealAt. */
  clue: z.object({
    kind: z.enum(CLUE_KINDS).default("note"),
    text: z.string(),
    /** Handwritten kicker above, e.g. "Petunjuk 1". */
    label: z.string().optional(),
    /** The polaroid's picture. */
    icon: Icon.optional(),
    /** redacted: when the bars lift; magnifier: when the lens sweeps. Default 0.6 s after the clue appears. */
    revealAt: TimeRef.optional(),
    /** note: type the text in. */
    type: z.boolean().default(true),
  }),
  headline: z.object({
    text: z.string(),
    /** Words (prefix match) drawn on a highlight box. */
    highlight: z.array(z.string()).default([]),
    /** Small chapter pill above, e.g. "MASALAH 1". */
    tag: z.string().optional(),
    size: Size.default("m"),
    align: z.enum(["left", "center"]).default("left"),
    /** Text color (palette key or CSS); a light color gets a dark glow, e.g. "#ffffff" over a globe in space. */
    color: Color.optional(),
  }),
} as const;

export type ElementType = keyof typeof ELEMENT_SCHEMAS;
export const ELEMENT_TYPES = Object.keys(ELEMENT_SCHEMAS) as ElementType[];
export const THREE_D_ELEMENTS: ElementType[] = ["diorama-3d", "object-3d", "city-3d"];
/** Elements that fill the frame and must not get the stop-motion boil jitter. */
export const STEADY_ELEMENTS: ElementType[] = [...THREE_D_ELEMENTS, "world-map", "globe-map", "mystery-set"];
export type ElementProps<T extends ElementType> = z.infer<(typeof ELEMENT_SCHEMAS)[T]>;
