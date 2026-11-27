// What a project's own scene (projects/<slug>/scenes/<name>.tsx, the `custom` element) imports:
//   import { type CustomScene, interpolate, drift, useStyle } from "../../../src/custom/kit";
// Motion must come from `t` (frames since the element entered): no timers, no Date, no Math.random,
// no CSS animations, so every render of a frame draws the same picture.
import { noise2D } from "@remotion/noise";
import type React from "react";

export { noise2D, noise3D } from "@remotion/noise";
export { AbsoluteFill, Easing, Img, interpolate, interpolateColors, random, spring, staticFile, useVideoConfig } from "remotion";
export { tilt, useStyle } from "../lib/context";
// paper-cut look: <Paper> is a cut-out sheet (rough edge, grain, shadow), <PaperIcon> a catalog icon, paperFilter()
// the same edge + shadow as a CSS filter for your own SVG shapes
export { Paper, PaperIcon } from "../paper/Paper";
export { paperFilter } from "../paper/PaperDefs";
// dark-mystery: the same people as mystery-set figures (feet at x, y; h px tall), and the night palette
export { Figure } from "../mystery/Figure";
export { tone } from "../mystery/kit";
export { INK, mix } from "../mystery/places";
export { FPS, HEIGHT, WIDTH } from "../lib/resolve";

export type CustomSceneProps = {
  /** Frames since the element entered (0 on its first frame); 30 per second. */
  t: number;
  /** Pixel size of the slot (1080x1920 for `full`). */
  box: { w: number; h: number };
  /** The element's `data` from storyboard.json. */
  data: Record<string, unknown>;
  /** Stable per element: pass it (plus a suffix) to random() / drift() for variety that repeats. */
  seed: string;
};
export type CustomScene = React.FC<CustomSceneProps>;

/** Slow smooth wander of up to ±amp px: makes a still layer breathe. Higher speed = faster. */
export const drift = (seed: string, t: number, amp = 6, speed = 0.012) => ({
  x: noise2D(`${seed}-x`, t * speed, 0) * amp,
  y: noise2D(`${seed}-y`, 0, t * speed) * amp,
});
