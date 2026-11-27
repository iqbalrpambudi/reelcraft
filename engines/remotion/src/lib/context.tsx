import React, { createContext, useContext } from "react";
import { random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { StylePreset } from "../styles/presets";
import type { ResolvedScene } from "./resolve";

type SceneCtx = { scene: ResolvedScene; style: StylePreset; offset: number };

const StyleContext = createContext<StylePreset | null>(null);
const LanguageContext = createContext<"id" | "en">("id");

export const LanguageProvider = LanguageContext.Provider;
/** Narration language of the video ("id" | "en"). */
export const useLanguage = () => useContext(LanguageContext);
const SceneContext = createContext<SceneCtx | null>(null);

export const StyleProvider: React.FC<{ style: StylePreset; children: React.ReactNode }> = ({ style, children }) => (
  <StyleContext.Provider value={style}>{children}</StyleContext.Provider>
);

export const SceneProvider: React.FC<SceneCtx & { children: React.ReactNode }> = ({ children, ...value }) => (
  <SceneContext.Provider value={value}>{children}</SceneContext.Provider>
);

export const useStyle = (): StylePreset => {
  const s = useContext(StyleContext);
  if (!s) throw new Error("useStyle() outside <StyleProvider>");
  return s;
};

export const useScene = () => {
  const s = useContext(SceneContext);
  if (!s) throw new Error("useScene() outside <SceneProvider>");
  return s;
};

/** Frame relative to the scene start (negative while the scene is still transitioning in). */
export const useSceneFrame = () => {
  const frame = useCurrentFrame();
  const ctx = useContext(SceneContext);
  return frame - (ctx?.offset ?? 0);
};

/** Quantize a frame to the style's drawing step — this is what makes motion feel stop-motion. */
export const stepFrame = (frame: number, step: number) => (step <= 1 ? frame : Math.floor(frame / step) * step);

export const useSteppedSceneFrame = () => {
  const style = useStyle();
  return stepFrame(useSceneFrame(), style.step);
};

/** Small hand-made jitter that changes every few drawings. Deterministic per seed. */
export const boil = (seed: string | number, frame: number, step: number, amp: number) => {
  if (amp <= 0) return { x: 0, y: 0, r: 0 };
  const i = Math.floor(frame / Math.max(1, step * 3));
  return {
    x: (random(`bx-${seed}-${i}`) - 0.5) * 2 * amp,
    y: (random(`by-${seed}-${i}`) - 0.5) * 2 * amp,
    r: (random(`br-${seed}-${i}`) - 0.5) * 2 * amp * 0.35,
  };
};

/** Springy 0→1 with a little overshoot, starting at `t = 0`. */
export const usePop = () => {
  const { fps } = useVideoConfig();
  return (t: number, opts: { damping?: number; stiffness?: number; mass?: number } = {}) =>
    t < 0
      ? 0
      : spring({ frame: t, fps, config: { damping: opts.damping ?? 10, stiffness: opts.stiffness ?? 160, mass: opts.mass ?? 0.7 } });
};

/** Seeded tilt in degrees, so every cut-out sits slightly crooked. */
export const tilt = (seed: string | number, max = 3) => (random(`tilt-${seed}`) - 0.5) * 2 * max;
