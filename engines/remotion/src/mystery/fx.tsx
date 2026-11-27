// Effects a dark-mystery scene can add over its place: lightning, light shafts, a wet floor, a screen of static, a VHS
// glitch, long shadows. Deterministic: everything reads the frame and a seed.
import React from "react";
import { random } from "remotion";
import { H, INK, mix, type Place, Svg, W } from "./places";

/** Frames (after the set entered) when a periodic effect fires, or the one time given. */
export const fireTimes = (seed: string, at: number | undefined, frames: number, every: [number, number]) => {
  if (at !== undefined) return [at];
  const out: number[] = [];
  for (let t = 12 + random(`${seed}-first`) * 30, i = 0; t < frames; i++) {
    out.push(Math.round(t));
    t += every[0] + random(`${seed}-gap${i}`) * (every[1] - every[0]);
  }
  return out;
};

/** A lightning strike's brightness `dt` frames after it: a flash, a dip, a second flash, a fade. */
export const strike = (times: number[], t: number) =>
  Math.max(
    0,
    ...times.map((at) => {
      const dt = t - at;
      if (dt < 0 || dt > 14) return 0;
      return dt < 2 ? 1 : dt < 4 ? 0.25 : dt < 6 ? 0.8 : 0.8 * (1 - (dt - 6) / 8);
    }),
  );

/** Whether a glitch is on at `t`: 8 frames from each time. */
export const glitchOn = (times: number[], t: number) => times.some((at) => t >= at && t < at + 8);

/** Rays fanning down from the light, breathing slowly: light through dust. */
export const Shafts: React.FC<{ light: Place["light"]; ground: number; f: number; seed: string }> = ({ light, ground, f, seed }) => (
  <Svg blur={8}>
    <defs>
      <linearGradient id={`${seed}-ray`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={light.color} stopOpacity={0.5} />
        <stop offset="1" stopColor={light.color} stopOpacity={0} />
      </linearGradient>
    </defs>
    {Array.from({ length: 7 }, (_, i) => {
      const r = (n: string) => random(`${seed}-ray${i}-${n}`);
      const a = (i - 3) * 0.16 + (r("a") - 0.5) * 0.08 + Math.sin(f / 70 + i) * 0.015;
      const len = (ground - light.y) * (1.05 + r("l") * 0.25);
      const w = 22 + r("w") * 46;
      const [ex, ey] = [light.x + Math.sin(a) * len, light.y + Math.cos(a) * len];
      const breathe = 0.45 + 0.35 * Math.sin(f / (40 + r("s") * 30) + i * 1.7);
      return <polygon key={i} points={`${light.x - 6},${light.y} ${light.x + 6},${light.y} ${ex + w},${ey} ${ex - w},${ey}`} fill={`url(#${seed}-ray)`} opacity={breathe} />;
    })}
  </Svg>
);

/** A wet floor: the light mirrored as a long streak under it, with ripples crossing it. */
export const Wet: React.FC<{ light: Place["light"]; ground: number; f: number; seed: string }> = ({ light, ground, f, seed }) => (
  <Svg>
    <defs>
      <linearGradient id={`${seed}-wet`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={light.color} stopOpacity={0.4} />
        <stop offset="1" stopColor={light.color} stopOpacity={0} />
      </linearGradient>
    </defs>
    <rect x={light.x - 70} y={ground + 8} width={140} height={H - ground} fill={`url(#${seed}-wet)`} style={{ filter: "blur(10px)" }} />
    {Array.from({ length: 9 }, (_, i) => {
      const y = ground + 30 + i * 46 + Math.sin(f / 9 + i) * 4;
      const w = 90 + random(`${seed}-rip${i}`) * 120 + Math.sin(f / 13 + i * 2) * 20;
      return <line key={i} x1={light.x - w / 2} y1={y} x2={light.x + w / 2} y2={y} stroke={light.color} strokeWidth={3} opacity={0.22 * (1 - i / 10)} strokeLinecap="round" />;
    })}
  </Svg>
);

/** Snow-noise on the hero screen with a rolling bar: a dead channel, a lost signal. */
export const Static: React.FC<{ hero: Place["hero"]; f: number; seed: string }> = ({ hero, f, seed }) => {
  const k = Math.floor(f / 2);
  const bar = ((f * 9) % (hero.h + 120)) - 60;
  return (
    <Svg>
      <g transform={`rotate(${hero.rotate ?? 0} ${hero.x + hero.w / 2} ${hero.y + hero.h / 2})`}>
        <clipPath id={`${seed}-scr`}>
          <rect x={hero.x} y={hero.y} width={hero.w} height={hero.h} />
        </clipPath>
        <g clipPath={`url(#${seed}-scr)`} opacity={0.55}>
          {Array.from({ length: 260 }, (_, i) => {
            const r = (n: string) => random(`${seed}-st${k}-${i}-${n}`);
            return <rect key={i} x={hero.x + r("x") * hero.w} y={hero.y + r("y") * hero.h} width={3 + r("w") * 7} height={3} fill={r("c") > 0.5 ? "#ffffff" : INK} />;
          })}
          <rect x={hero.x} y={hero.y + bar} width={hero.w} height={40} fill="#ffffff" opacity={0.12} />
        </g>
      </g>
    </Svg>
  );
};

/** Long soft shadows on the floor, thrown away from the light by each person. */
export const Shadows: React.FC<{ xs: { x: number; size: number }[]; light: Place["light"]; ground: number }> = ({ xs, light, ground }) => (
  <Svg blur={6}>
    {xs.map(({ x, size }, i) => {
      const away = Math.max(-1, Math.min(1, (x - light.x) / 400));
      const len = 160 + Math.abs(away) * 220;
      return <ellipse key={i} cx={x + away * len * 0.6} cy={ground + 6} rx={len * size} ry={20 * size} fill={INK} opacity={0.55} />;
    })}
  </Svg>
);

/** The sky lit by a strike: behind the place, so its silhouettes stand out against it. */
export const SkyFlash: React.FC<{ k: number }> = ({ k }) => (
  <Svg>
    <rect x={-300} y={-300} width={W + 600} height={H + 600} fill={mix("#dfe6ff", "#ffffff", 0.5)} opacity={0.6 * k} />
  </Svg>
);
