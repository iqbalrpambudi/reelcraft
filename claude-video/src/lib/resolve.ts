// Turns storyboard + voice timing + SFX manifest into frame-exact props (props.json).
// Pure TS: used by scripts/build-props.ts and by components (resolveTimeRef).
import type { ElementSpec, Scene, Storyboard, TimeRef, Transition } from "../schema/storyboard";
import type { StyleOverrides } from "../styles/presets";

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
/** Silence before the voice starts in each scene (s). */
export const LEAD_IN = 0.25;
/** Silence after the voice ends in each scene (s). */
export const TAIL = 0.45;
const WORDS_PER_SECOND: Record<string, number> = { id: 2.4, en: 2.7 };

export const TRANSITION_FRAMES: Record<Transition, number> = {
  cut: 0,
  pop: 10,
  "slide-stack": 14,
  "paper-fold": 16,
  tear: 14,
};

/** Word timing in frames, relative to scene start. */
export type Word = { text: string; start: number; end: number };

export type ResolvedElement = ElementSpec & { index: number; enterFrame: number; exitFrame: number | null };
export type ResolvedSfx = { cue: string; file: string; from: number; volume: number };

export type ResolvedScene = Omit<Scene, "elements" | "sfx"> & {
  index: number;
  /** Absolute frame where this scene's time window starts. */
  from: number;
  durationInFrames: number;
  /** Audio path under public/, or null when durations are estimated. */
  audio: string | null;
  /** Frame (scene-relative) where the voice clip starts. */
  audioOffset: number;
  estimated: boolean;
  words: Word[];
  elements: ResolvedElement[];
  sfx: ResolvedSfx[];
  /** Frames of the transition into this scene (from the previous scene's transitionOut). */
  inFrames: number;
  inType: Transition;
  outFrames: number;
};

export type VideoProps = {
  slug: string;
  title: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  language: "id" | "en";
  style: string;
  styleOverrides: StyleOverrides;
  captions: { enabled: boolean; maxWords: number; uppercase?: boolean };
  music: { file: string; volume: number; duckTo: number } | null;
  scenes: ResolvedScene[];
  /** Absolute [start, end] frames where narration is audible (for music ducking). */
  narrationIntervals: [number, number][];
  estimated: boolean;
  builtAt: string;
};

/** Seconds-based timing written by scripts/tts.ts (public/projects/<slug>/timing.json). */
export type TimingFile = {
  scenes: Record<
    string,
    { text: string; hash: string; file: string; duration: number; words: { text: string; start: number; end: number }[] }
  >;
  /** One take cut per scene in the pauses (reelcraft, Gemini): each clip already holds its share of the pause, so the
   *  lead-in/tail silence is added only before the first and after the last scene. */
  gapless?: boolean;
};

export type SfxManifest = {
  entries: Record<string, { prompt: string; duration?: number; file: string; createdAt: string }>;
};

export const sfxId = (cue: string, duration?: number) => {
  const base = cue
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return duration ? `${base}-${duration}s` : base;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "");

export const splitWords = (text: string) => text.split(/\s+/).filter(Boolean);

/** Estimated word timings (seconds from voice start) when there is no audio yet. */
export const estimateWords = (text: string, language: string) => {
  const words = splitWords(text);
  const total = words.length / (WORDS_PER_SECOND[language] ?? 2.5);
  const weights = words.map((w) => w.length + 2 + (/[.,!?;:]$/.test(w) ? 3 : 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  let t = 0;
  return {
    duration: total,
    words: words.map((w, i) => {
      const d = (weights[i] / sum) * total;
      const out = { text: w, start: t, end: t + d * 0.92 };
      t += d;
      return out;
    }),
  };
};

type TimeCtx = { durationInFrames: number; outFrames: number; words: Word[]; fps: number };

/** Resolve a TimeRef to a scene-relative frame. Returns null when a word/text ref cannot be found. */
export const resolveTimeRef = (ref: TimeRef, ctx: TimeCtx): number | null => {
  if (typeof ref === "number") return Math.round(ref * ctx.fps);
  if (ref === "start") return 0;
  if (ref === "end") return ctx.durationInFrames;
  if (ref === "transition") return ctx.durationInFrames - Math.ceil(ctx.outFrames / 2);
  if (ref.startsWith("word:")) {
    const n = Number(ref.slice(5));
    const w = ctx.words[n - 1];
    return w ? w.start : null;
  }
  if (ref.startsWith("text:")) {
    const needle = splitWords(ref.slice(5)).map(norm).filter(Boolean);
    if (needle.length === 0) return null;
    const ws = ctx.words.map((w) => norm(w.text));
    for (let i = 0; i < ws.length; i++) {
      if (needle.every((n, j) => (j === 0 ? ws[i + j]?.includes(n) : ws[i + j] === n || ws[i + j]?.startsWith(n)))) {
        return ctx.words[i].start;
      }
    }
    return null;
  }
  return null;
};

export const resolveProps = (opts: {
  storyboard: Storyboard;
  timing: TimingFile | null;
  sfx: SfxManifest | null;
  forceEstimate?: boolean;
}): { props: VideoProps; warnings: string[] } => {
  const { storyboard: sb, timing, sfx } = opts;
  const warnings: string[] = [];
  const scenes: ResolvedScene[] = [];
  let cursor = 0;
  let anyEstimated = false;

  sb.scenes.forEach((scene, index) => {
    const t = timing?.scenes[scene.id];
    const useAudio = !opts.forceEstimate && t && t.text === scene.narration;
    if (t && t.text !== scene.narration && !opts.forceEstimate) {
      warnings.push(`[${scene.id}] narration changed since the voice was generated — using an estimate. Run \`pnpm tts ${sb.slug}\`.`);
    }
    const voice = useAudio ? { duration: t.duration, words: t.words } : estimateWords(scene.narration, sb.language);
    if (!useAudio) anyEstimated = true;

    const gapless = Boolean(useAudio && timing?.gapless);
    const lead = gapless && index > 0 ? 0 : LEAD_IN;
    const tail = gapless && index < sb.scenes.length - 1 ? 0 : TAIL;
    const audioOffset = Math.round(lead * FPS);
    const durationInFrames = Math.ceil((lead + voice.duration + tail + scene.hold) * FPS);
    const words: Word[] = voice.words.map((w) => ({
      text: w.text,
      start: audioOffset + Math.round(w.start * FPS),
      end: audioOffset + Math.max(Math.round(w.start * FPS) + 1, Math.round(w.end * FPS)),
    }));

    const prev = index > 0 ? sb.scenes[index - 1] : null;
    const inType: Transition = prev ? prev.transitionOut : "cut";
    const inFrames = TRANSITION_FRAMES[inType];
    const outType: Transition = index < sb.scenes.length - 1 ? scene.transitionOut : "cut";
    const outFrames = TRANSITION_FRAMES[outType];
    const ctx: TimeCtx = { durationInFrames, outFrames, words, fps: FPS };

    const elements: ResolvedElement[] = scene.elements.map((el, i) => {
      let enterFrame = resolveTimeRef(el.enterAt, ctx);
      if (enterFrame === null) {
        warnings.push(`[${scene.id}] element ${i} (${el.type}): enterAt "${String(el.enterAt)}" not found in narration — using scene start.`);
        enterFrame = 0;
      }
      let exitFrame: number | null = null;
      if (el.exitAt !== undefined) {
        exitFrame = resolveTimeRef(el.exitAt, ctx);
        if (exitFrame === null) warnings.push(`[${scene.id}] element ${i} (${el.type}): exitAt "${String(el.exitAt)}" not found.`);
      }
      return { ...el, index: i, enterFrame, exitFrame };
    });

    const resolvedSfx: ResolvedSfx[] = [];
    for (const cue of scene.sfx) {
      const id = sfxId(cue.cue, cue.duration);
      const entry = sfx?.entries[id];
      const at = resolveTimeRef(cue.at, ctx);
      if (!entry) {
        warnings.push(`[${scene.id}] SFX "${cue.cue}" not generated yet — run \`pnpm sfx ${sb.slug}\`.`);
        continue;
      }
      if (at === null) {
        warnings.push(`[${scene.id}] SFX "${cue.cue}": at "${String(cue.at)}" not found — skipped.`);
        continue;
      }
      resolvedSfx.push({ cue: cue.cue, file: entry.file, from: cursor + at, volume: cue.volume });
    }

    const { elements: _e, sfx: _s, ...rest } = scene;
    scenes.push({
      ...rest,
      index,
      from: cursor,
      durationInFrames,
      audio: useAudio ? t.file : null,
      audioOffset,
      estimated: !useAudio,
      words,
      elements,
      sfx: resolvedSfx,
      inFrames,
      inType,
      outFrames,
    });
    cursor += durationInFrames;
  });

  const narrationIntervals: [number, number][] = scenes
    .filter((s) => s.words.length > 0)
    .map((s) => [s.from + s.words[0].start, s.from + s.words[s.words.length - 1].end]);

  return {
    warnings,
    props: {
      slug: sb.slug,
      title: sb.title,
      fps: FPS,
      width: WIDTH,
      height: HEIGHT,
      durationInFrames: cursor,
      language: sb.language,
      style: sb.style,
      styleOverrides: sb.styleOverrides as StyleOverrides,
      captions: sb.captions,
      music: sb.music,
      scenes,
      narrationIntervals,
      estimated: anyEstimated,
      builtAt: new Date().toISOString(),
    },
  };
};
