import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { useStyle } from "../lib/context";

/**
 * SVG filters shared by every paper element (mounted once per video):
 *  - #pc-paper : rough cut edge + paper fibre grain, for HTML cut-outs (px units)
 *  - #pc-icon  : the same for 100x100 SVG icons (user units)
 */
export const PaperDefs: React.FC = () => {
  const style = useStyle();
  const g = 0.55; // grain contrast inside each sheet
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
      <defs>
        <filter id="pc-paper" x="-4%" y="-4%" width="108%" height="108%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves={2} seed={7} result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale={style.roughness * 2} xChannelSelector="R" yChannelSelector="G" result="cut" />
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves={3} seed={11} result="fib" />
          <feColorMatrix in="fib" type="saturate" values="0" result="fibGray" />
          <feComponentTransfer in="fibGray" result="tone">
            <feFuncR type="linear" slope={g * 0.3} intercept={1 - g * 0.2} />
            <feFuncG type="linear" slope={g * 0.3} intercept={1 - g * 0.2} />
            <feFuncB type="linear" slope={g * 0.3} intercept={1 - g * 0.2} />
            <feFuncA type="discrete" tableValues="1" />
          </feComponentTransfer>
          <feBlend in="cut" in2="tone" mode="multiply" result="tex" />
          <feComposite in="tex" in2="cut" operator="in" />
        </filter>
        <filter id="pc-icon" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.12" numOctaves={2} seed={3} result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale={style.roughness * 0.35} xChannelSelector="R" yChannelSelector="G" result="cut" />
          <feDropShadow in="cut" dx="0" dy="0.7" stdDeviation="0.6" floodColor="#000" floodOpacity="0.28" />
        </filter>
      </defs>
    </svg>
  );
};

/** Full-frame paper grain + soft vignette laid over everything. */
export const GrainOverlay: React.FC = () => {
  const style = useStyle();
  const f = useCurrentFrame();
  // Flashlight: the bright spot wanders slowly around the upper middle, edges fall off to near-black.
  const sx = 50 + Math.sin(f / 70) * 9;
  const sy = 44 + Math.cos(f / 95) * 6;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg width="100%" height="100%" style={{ position: "absolute", mixBlendMode: "multiply", opacity: style.grain }}>
        <filter id="pc-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves={3} seed={2} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#pc-grain)" />
      </svg>
      <AbsoluteFill
        style={{
          background:
            style.spotlight === undefined
              ? "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.22) 100%)"
              : `radial-gradient(ellipse 85% 62% at ${sx}% ${sy}%, rgba(0,0,0,0) 40%, rgba(0,0,0,${style.spotlight}) 100%)`,
        }}
      />
    </AbsoluteFill>
  );
};

/** CSS filter chain: rough paper edge + layered drop shadow. `depth` scales the lift. */
export const paperFilter = (shadow: string, shadowDepth: number, depth = 1, rough = true) => {
  const d = shadowDepth * depth;
  const parts = [] as string[];
  if (rough) parts.push("url(#pc-paper)");
  if (d > 0) parts.push(`drop-shadow(0px ${(d * 0.25).toFixed(1)}px 0px ${shadow})`, `drop-shadow(0px ${d.toFixed(1)}px ${(d * 1.2).toFixed(1)}px ${shadow})`);
  return parts.join(" ");
};
