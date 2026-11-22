// Storyboard schema — the single file Claude writes per video (projects/<slug>/storyboard.json).
// Pure zod, shared by the Remotion bundle and the bun scripts.
import { z } from "zod";
import { COLOR_KEYS, FONT_KEYS } from "../styles/presets";

/**
 * When something happens inside a scene:
 *  - number        seconds from scene start
 *  - "start"       scene start
 *  - "end"         scene end
 *  - "transition"  when the outgoing transition begins
 *  - "word:N"      when the Nth narration word (1-based) is spoken
 *  - "text:foo"    when the first word containing "foo" is spoken (survives script edits; preferred)
 */
export const TimeRef = z.union([
  z.number().min(0),
  z.string().regex(/^(start|end|transition|word:\d+|text:.+)$/, 'Use a number, "start", "end", "transition", "word:N" or "text:<word>"'),
]);
export type TimeRef = z.infer<typeof TimeRef>;

/** Box in percent of the 1080x1920 frame. */
export const Box = z.object({
  x: z.number().min(-50).max(150),
  y: z.number().min(-50).max(150),
  w: z.number().min(1).max(200),
  h: z.number().min(1).max(200),
});
export const Slot = z.union([z.enum(["top", "center", "bottom", "full", "upper", "lower"]), Box]);
export type Slot = z.infer<typeof Slot>;

export const ElementSpec = z.object({
  type: z.string(),
  props: z.record(z.string(), z.unknown()).default({}),
  slot: Slot.default("center"),
  enterAt: TimeRef.default("start"),
  exitAt: TimeRef.optional(),
  /** Changes the random tilt/jitter of this element. */
  seed: z.number().int().optional(),
});
export type ElementSpec = z.infer<typeof ElementSpec>;

export const BACKGROUND_TYPES = ["paper", "layers", "sunburst", "clouds", "confetti", "cork", "none"] as const;
export const Background = z.object({
  type: z.enum(BACKGROUND_TYPES).default("paper"),
  /** Palette key or CSS color for the base sheet. */
  color: z.string().optional(),
  /** Palette key or CSS color for decoration (layers, rays…). */
  accent: z.string().optional(),
});

export const SfxCue = z.object({
  /** Natural-language prompt for ElevenLabs sound generation. Same text = same cached file. */
  cue: z.string().min(2),
  at: TimeRef.default("start"),
  volume: z.number().min(0).max(2).default(0.5),
  /** Seconds, 0.5–22. Omit to let ElevenLabs decide. */
  duration: z.number().min(0.5).max(22).optional(),
});
export type SfxCue = z.infer<typeof SfxCue>;

export const TRANSITIONS = ["cut", "pop", "slide-stack", "paper-fold", "tear"] as const;
export const Transition = z.enum(TRANSITIONS);
export type Transition = z.infer<typeof Transition>;

export const Scene = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "scene id: lowercase letters, digits, dashes"),
  narration: z.string().min(1),
  mode: z.enum(["2d", "3d"]).default("2d"),
  background: Background.default({ type: "paper" }),
  elements: z.array(ElementSpec).default([]),
  transitionOut: Transition.default("pop"),
  sfx: z.array(SfxCue).default([]),
  /** Extra seconds to hold after the narration ends. */
  hold: z.number().min(0).max(5).default(0),
  captions: z.boolean().default(true),
});
export type Scene = z.infer<typeof Scene>;

const ColorOverrides = z.partialRecord(z.enum(COLOR_KEYS), z.string());

export const StyleOverridesSchema = z
  .object({
    colors: ColorOverrides,
    fonts: z.object({ display: z.enum(FONT_KEYS), body: z.enum(FONT_KEYS) }).partial(),
    grain: z.number().min(0).max(0.5),
    roughness: z.number().min(0).max(10),
    shadowDepth: z.number().min(0).max(40),
    step: z.number().int().min(1).max(4),
    boil: z.number().min(0).max(4),
    captionUppercase: z.boolean(),
    captionStyle: z.enum(["paper", "outline", "word"]),
    spotlight: z.number().min(0).max(1),
    three: z
      .object({
        background: z.string(),
        ambient: z.number(),
        key: z.number(),
        keyColor: z.string(),
        fog: z.boolean(),
      })
      .partial(),
  })
  .partial();

export const VoiceSettings = z
  .object({
    stability: z.number().min(0).max(1),
    similarity_boost: z.number().min(0).max(1),
    style: z.number().min(0).max(1),
    speed: z.number().min(0.7).max(1.2),
    use_speaker_boost: z.boolean(),
  })
  .partial();

export const Storyboard = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  language: z.enum(["id", "en"]),
  style: z.string().default("kraft-warm"),
  styleOverrides: StyleOverridesSchema.default({}),
  /** ElevenLabs voice id; null = ELEVENLABS_VOICE_ID from .env. */
  voiceId: z.string().nullable().default(null),
  voiceSettings: VoiceSettings.default({}),
  music: z
    .object({
      /** Path under public/, e.g. "assets/music/calm.mp3". */
      file: z.string(),
      volume: z.number().min(0).max(1).default(0.22),
      /** Music volume multiplier while narration plays. */
      duckTo: z.number().min(0).max(1).default(0.35),
    })
    .nullable()
    .default(null),
  captions: z
    .object({
      enabled: z.boolean().default(true),
      maxWords: z.number().int().min(1).max(6).default(3),
      uppercase: z.boolean().optional(),
    })
    .default({ enabled: true, maxWords: 3 }),
  scenes: z.array(Scene).min(1),
});
export type Storyboard = z.infer<typeof Storyboard>;
export type StoryboardInput = z.input<typeof Storyboard>;
