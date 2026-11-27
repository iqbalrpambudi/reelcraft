// Weather that keeps a set alive when nothing else moves: rain, drifting fog, dust in the light.
import React from "react";
import { random } from "remotion";
import type { Weather } from "./names";

const W = 1080;
const H = 1920;
const B = 240;

const Svg: React.FC<{ children: React.ReactNode; blur?: number }> = ({ children, blur }) => (
  <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, overflow: "visible", filter: blur ? `blur(${blur}px)` : undefined }}>
    {children}
  </svg>
);

const Rain: React.FC<{ f: number; seed: string }> = ({ f, seed }) => (
  <Svg>
    {Array.from({ length: 110 }, (_, i) => {
      const r = (n: string) => random(`${seed}-rain${i}-${n}`);
      const len = 40 + r("l") * 50;
      const span = H + 2 * B;
      const y = ((r("y") * span + f * (42 + r("s") * 22)) % span) - B;
      const x = r("x") * (W + 2 * B) - B + y * 0.12;
      return <line key={i} x1={x} y1={y} x2={x - len * 0.12} y2={y + len} stroke="#b8c6ff" strokeWidth={2 + r("w") * 1.5} opacity={0.18 + r("o") * 0.25} />;
    })}
  </Svg>
);

const Fog: React.FC<{ f: number; seed: string }> = ({ f, seed }) => (
  <Svg blur={34}>
    {Array.from({ length: 6 }, (_, i) => {
      const r = (n: string) => random(`${seed}-fog${i}-${n}`);
      const span = W + 2 * B + 1200;
      const x = ((r("x") * span + f * (0.6 + r("s") * 0.8)) % span) - B - 600;
      return <ellipse key={i} cx={x} cy={1080 + r("y") * 380} rx={520 + r("w") * 380} ry={110 + r("h") * 90} fill="#d8deff" opacity={0.1 + r("o") * 0.06} />;
    })}
  </Svg>
);

const Dust: React.FC<{ f: number; seed: string; light: { x: number; y: number; color: string } }> = ({ f, seed, light }) => (
  <Svg>
    {Array.from({ length: 46 }, (_, i) => {
      const r = (n: string) => random(`${seed}-dust${i}-${n}`);
      const x = light.x + (r("x") - 0.5) * 760 + Math.sin(f / 50 + i) * 18;
      const y = light.y + 80 + ((r("y") * 900 - f * (0.25 + r("s") * 0.35)) % 900 + 900) % 900;
      const near = Math.max(0, 1 - Math.hypot(x - light.x, (y - light.y) * 0.5) / 520); // brightest in the light
      return <circle key={i} cx={x} cy={y} r={1.6 + r("r") * 2.6} fill={light.color} opacity={0.15 + near * 0.6} />;
    })}
  </Svg>
);

const Snow: React.FC<{ f: number; seed: string }> = ({ f, seed }) => (
  <Svg>
    {Array.from({ length: 90 }, (_, i) => {
      const r = (n: string) => random(`${seed}-snow${i}-${n}`);
      const span = H + 2 * B;
      const y = ((r("y") * span + f * (2 + r("s") * 3)) % span) - B;
      const x = r("x") * (W + 2 * B) - B + Math.sin(f / 30 + i) * 26;
      return <circle key={i} cx={x} cy={y} r={2.5 + r("r") * 5} fill="#eef2ff" opacity={0.35 + r("o") * 0.45} />;
    })}
  </Svg>
);

/** Sparks rising from below: a fire nearby, something burning. */
const Embers: React.FC<{ f: number; seed: string; light: { color: string } }> = ({ f, seed, light }) => (
  <Svg>
    {Array.from({ length: 40 }, (_, i) => {
      const r = (n: string) => random(`${seed}-emb${i}-${n}`);
      const span = H * 0.8;
      const y = H + B - ((r("y") * span + f * (3 + r("s") * 4)) % span);
      const x = r("x") * W + Math.sin(f / 12 + i * 3) * 30;
      const fade = Math.min(1, (y - (H + B - span)) / 300);
      return <circle key={i} cx={x} cy={y} r={2 + r("r") * 3} fill={light.color} opacity={(0.4 + r("o") * 0.5) * fade * (0.6 + 0.4 * Math.sin(f / 3 + i))} />;
    })}
  </Svg>
);

/** Weather drawn behind the foreground (fog, dust, embers) or in front of everything (rain, snow). */
export const Ambient: React.FC<{ weather: Weather; front: boolean; f: number; seed: string; light: { x: number; y: number; color: string } }> = ({
  weather,
  front,
  f,
  seed,
  light,
}) => {
  if (front) return weather === "rain" ? <Rain f={f} seed={seed} /> : weather === "snow" ? <Snow f={f} seed={seed} /> : null;
  if (weather === "embers") return <Embers f={f} seed={seed} light={light} />;
  if (weather === "fog") return <Fog f={f} seed={seed} />;
  if (weather === "dust") return <Dust f={f} seed={seed} light={light} />;
  return null;
};
