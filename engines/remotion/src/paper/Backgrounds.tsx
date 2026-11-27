import React from "react";
import { AbsoluteFill, interpolate, random } from "remotion";
import { boil, useScene, useSteppedSceneFrame, useStyle } from "../lib/context";
import { HEIGHT, WIDTH } from "../lib/resolve";
import { resolveColor } from "../styles/presets";
import { PaperIcon } from "./Paper";
import { paperFilter } from "./PaperDefs";

const mix = (a: string, b: string, t: number) => `color-mix(in srgb, ${a} ${Math.round((1 - t) * 100)}%, ${b})`;

/** Wavy hill silhouette across the full width, as an SVG path. */
const hillPath = (top: number, amp: number, seed: string, waves = 2.2) => {
  const pts: string[] = [];
  const phase = random(`${seed}-ph`) * Math.PI * 2;
  for (let x = -40; x <= WIDTH + 40; x += 20) {
    const y = top + Math.sin((x / WIDTH) * Math.PI * waves + phase) * amp + (random(`${seed}-${x}`) - 0.5) * 6;
    pts.push(`${x},${y.toFixed(1)}`);
  }
  return `M-40,${HEIGHT + 40} L${pts.join(" L")} L${WIDTH + 40},${HEIGHT + 40} Z`;
};

const CORK = "#b48553";

export const SceneBackground: React.FC = () => {
  const { scene } = useScene();
  const s = useStyle();
  const f = useSteppedSceneFrame();
  const bg = scene.background ?? { type: "paper" };
  if (bg.type === "none") return null;
  const base = resolveColor(s, bg.color ?? (bg.type === "cork" ? CORK : undefined), "bg");
  const accent = resolveColor(s, bg.accent, "paper2");
  const seed = `bg-${scene.id}`;

  return (
    <AbsoluteFill style={{ background: base }}>
      {bg.type === "layers" && (
        <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          {[0, 1, 2].map((i) => {
            const drift = interpolate(f, [0, scene.durationInFrames], [0, (i + 1) * 14]);
            return (
              <g key={i} transform={`translate(${(i % 2 ? -1 : 1) * drift} 0)`} style={{ filter: paperFilter(s.colors.shadow, s.shadowDepth, 0.8, false) }}>
                <path
                  d={hillPath(HEIGHT * (0.66 + i * 0.09), 34 - i * 6, `${seed}-${i}`)}
                  fill={mix(accent, s.colors.ink, i * 0.12)}
                  filter="url(#pc-paper)"
                />
              </g>
            );
          })}
        </svg>
      )}

      {bg.type === "sunburst" && (
        <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0 }}>
          <g transform={`translate(${WIDTH / 2} ${HEIGHT * 0.42}) rotate(${f * 0.15})`}>
            {Array.from({ length: 16 }, (_, i) => {
              const a0 = (i / 16) * Math.PI * 2;
              const a1 = a0 + Math.PI / 16;
              const R = 1600;
              return (
                <polygon
                  key={i}
                  points={`0,0 ${Math.cos(a0) * R},${Math.sin(a0) * R} ${Math.cos(a1) * R},${Math.sin(a1) * R}`}
                  fill={accent}
                  opacity={0.55}
                />
              );
            })}
          </g>
        </svg>
      )}

      {bg.type === "clouds" &&
        [0, 1, 2, 3].map((i) => {
          const y = 180 + i * 330 + random(`${seed}-cy${i}`) * 80;
          const speed = 0.4 + random(`${seed}-cs${i}`) * 0.5;
          const x = ((random(`${seed}-cx${i}`) * WIDTH + f * speed) % (WIDTH + 400)) - 260;
          const b = boil(`${seed}-c${i}`, f, s.step, s.boil);
          return (
            <div key={i} style={{ position: "absolute", left: x + b.x, top: y + b.y, opacity: 0.95 }}>
              <PaperIcon name="cloud" size={220 + random(`${seed}-cz${i}`) * 120} depth={0.6} />
            </div>
          );
        })}

      {bg.type === "cork" && (
        <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0 }}>
          {Array.from({ length: 900 }, (_, i) => (
            <ellipse
              key={i}
              cx={random(`${seed}-kx${i}`) * WIDTH}
              cy={random(`${seed}-ky${i}`) * HEIGHT}
              rx={2 + random(`${seed}-kr${i}`) * 5}
              ry={1.5 + random(`${seed}-kq${i}`) * 3}
              fill={i % 3 ? s.colors.ink : s.colors.paper}
              opacity={i % 3 ? 0.13 : 0.18}
            />
          ))}
        </svg>
      )}

      {bg.type === "confetti" &&
        Array.from({ length: 26 }, (_, i) => {
          const x = random(`${seed}-fx${i}`) * WIDTH;
          const y0 = random(`${seed}-fy${i}`) * HEIGHT;
          const y = (y0 + f * (1.2 + random(`${seed}-fv${i}`) * 1.5)) % (HEIGHT + 60);
          const colors = [s.colors.accent, s.colors.accent2, s.colors.accent3, s.colors.paper];
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: x,
                top: y - 30,
                width: 18 + random(`${seed}-fw${i}`) * 18,
                height: 10 + random(`${seed}-fh${i}`) * 10,
                background: colors[i % colors.length],
                transform: `rotate(${random(`${seed}-fr${i}`) * 360 + f * 3}deg)`,
                filter: paperFilter(s.colors.shadow, s.shadowDepth, 0.25, false),
              }}
            />
          );
        })}
    </AbsoluteFill>
  );
};
