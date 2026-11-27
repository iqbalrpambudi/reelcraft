import React from "react";
import { AbsoluteFill, Easing, interpolate, random, useCurrentFrame } from "remotion";
import { stepFrame, useStyle } from "../lib/context";
import { HEIGHT, WIDTH, type ResolvedScene } from "../lib/resolve";
import type { Transition } from "../schema/storyboard";

/**
 * Wraps one scene and applies its incoming and outgoing transition.
 * Each transition straddles the scene boundary: half before, half after.
 * The scene's Sequence starts `ceil(inFrames/2)` frames before scene.from.
 */
const ease = Easing.bezier(0.65, 0, 0.35, 1);

const tornClip = (progress: number, seed: string) => {
  // Vertical torn edge sweeping left → right; region to the left of it is visible.
  const edge = progress * (WIDTH + 120) - 60;
  const pts: string[] = ["0px 0px"];
  for (let y = 0; y <= HEIGHT; y += 48) {
    const j = (random(`${seed}-${y}`) - 0.5) * 46;
    pts.push(`${(edge + j).toFixed(1)}px ${y}px`);
  }
  pts.push(`0px ${HEIGHT}px`);
  return `polygon(${pts.join(", ")})`;
};

const enterStyle = (type: Transition, p: number, seed: string, shadow: string): React.CSSProperties => {
  const e = ease(p);
  switch (type) {
    case "pop":
      return { opacity: interpolate(p, [0, 0.6], [0, 1], { extrapolateRight: "clamp" }), transform: `scale(${interpolate(e, [0, 1], [1.08, 1])})` };
    case "slide-stack":
      return {
        transform: `translateY(${(1 - e) * 105}%) rotate(${(1 - e) * -4}deg)`,
        boxShadow: `0 -30px 60px ${shadow}`,
      };
    case "tear":
      return { clipPath: tornClip(e, seed) };
    case "paper-fold":
      return { transform: `scale(${interpolate(e, [0, 1], [0.94, 1])})`, filter: `brightness(${interpolate(e, [0, 1], [0.75, 1])})` };
    default:
      return {};
  }
};

const exitStyle = (type: Transition, p: number): React.CSSProperties => {
  const e = ease(p);
  switch (type) {
    case "slide-stack":
      return { transform: `scale(${interpolate(e, [0, 1], [1, 0.92])})`, filter: `brightness(${interpolate(e, [0, 1], [1, 0.7])})` };
    case "paper-fold":
      return {
        transform: `perspective(2200px) rotateX(${interpolate(e, [0, 1], [0, 96])}deg)`,
        transformOrigin: "50% 0%",
        filter: `brightness(${interpolate(e, [0, 1], [1, 0.6])})`,
        zIndex: 1000,
      };
    case "pop":
      return { transform: `scale(${interpolate(e, [0, 1], [1, 0.96])})` };
    default:
      return {};
  }
};

export const SceneShell: React.FC<{ scene: ResolvedScene; outType: Transition; children: React.ReactNode }> = ({ scene, outType, children }) => {
  const style = useStyle();
  const raw = useCurrentFrame();
  const frame = stepFrame(raw, style.step);
  const inHalf = Math.ceil(scene.inFrames / 2);
  const total = inHalf + scene.durationInFrames + Math.floor(scene.outFrames / 2);

  let css: React.CSSProperties = {};
  // Torn-paper backing strip for the tear transition (white fibrous edge).
  let tearEdge: React.ReactNode = null;
  if (scene.inFrames > 0 && frame < scene.inFrames) {
    const p = frame / scene.inFrames;
    css = enterStyle(scene.inType, p, `tear-${scene.id}`, style.colors.shadow);
    if (scene.inType === "tear") {
      tearEdge = (
        <AbsoluteFill
          style={{ background: style.colors.paper, clipPath: tornClip(ease(p) + 18 / WIDTH, `tear-${scene.id}`), filter: `drop-shadow(8px 0 10px ${style.colors.shadow})` }}
        />
      );
    }
  } else if (scene.outFrames > 0 && frame >= total - scene.outFrames) {
    const p = (frame - (total - scene.outFrames)) / scene.outFrames;
    css = exitStyle(outType, p);
  }

  return (
    <AbsoluteFill style={{ zIndex: (css.zIndex as number | undefined) ?? scene.index + 1 }}>
      {tearEdge}
      <AbsoluteFill style={{ overflow: "hidden", ...css, zIndex: undefined }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};
