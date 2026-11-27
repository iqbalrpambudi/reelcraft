// The dark-mystery sets: flat 2D night places drawn as layers back to front, so the camera can move them at
// different speeds (parallax). Each set has one hero surface (a screen, a poster, a book…) the scene's clue is shown on.
import React from "react";
import { random } from "remotion";
import type { StylePreset } from "../styles/presets";
import type { PlaceName, Weather } from "./names";

export type Surface = "screen" | "paper";
export type Place = {
  /** Back to front. The stage layer is where the hero content, figures, marks and pins are drawn. */
  layers: { depth: number; node: React.ReactNode; stage?: boolean }[];
  hero: { x: number; y: number; w: number; h: number; surface: Surface; rotate?: number; ink?: string; text?: { x: number; y: number; w: number; h: number } };
  /** y figures stand on. */
  ground: number;
  light: { x: number; y: number; color: string };
  weather: Weather;
};

export const B = 240; // bleed drawn around the frame so camera moves never show an edge
export const W = 1080;
export const H = 1920;

/** Linear mix of two #rrggbb colors. */
export const mix = (a: string, b: string, t: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
};

export const INK = "#06070e"; // silhouettes and the darkest foreground

export const Svg: React.FC<{ children: React.ReactNode; blur?: number }> = ({ children, blur }) => (
  <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, overflow: "visible", filter: blur ? `blur(${blur}px)` : undefined }}>
    {children}
  </svg>
);

export const Fill: React.FC<{ fill: string; y?: number }> = ({ fill, y = -B }) => <rect x={-B} y={y} width={W + 2 * B} height={H + 2 * B - (y + B)} fill={fill} />;

/** A soft round glow (light source). */
export const Glow: React.FC<{ id: string; x: number; y: number; r: number; color: string; opacity: number }> = ({ id, x, y, r, color, opacity }) => (
  <>
    <defs>
      <radialGradient id={id}>
        <stop offset="0" stopColor={color} stopOpacity={opacity} />
        <stop offset="1" stopColor={color} stopOpacity={0} />
      </radialGradient>
    </defs>
    <circle cx={x} cy={y} r={r} fill={`url(#${id})`} />
  </>
);

/** A cone of light from a source line (x0..x1 at y0) to a wider line (x2..x3 at y1). */
export const Cone: React.FC<{ id: string; pts: [number, number, number, number, number, number]; color: string; opacity: number }> = ({ id, pts, color, opacity }) => {
  const [x0, x1, y0, x2, x3, y1] = pts;
  return (
    <>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity={opacity} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <polygon points={`${x0},${y0} ${x1},${y0} ${x3},${y1} ${x2},${y1}`} fill={`url(#${id})`} />
    </>
  );
};

export const Sky: React.FC<{ id: string; top: string; bottom: string; stars?: number; seed: string }> = ({ id, top, bottom, stars = 0, seed }) => (
  <Svg>
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={top} />
        <stop offset="1" stopColor={bottom} />
      </linearGradient>
    </defs>
    <rect x={-B} y={-B} width={W + 2 * B} height={H + 2 * B} fill={`url(#${id})`} />
    {Array.from({ length: stars }, (_, i) => (
      <circle key={i} cx={random(`${seed}-sx${i}`) * (W + 2 * B) - B} cy={random(`${seed}-sy${i}`) * 700 - 100} r={1.5 + random(`${seed}-sr${i}`) * 2} fill="#ffffff" opacity={0.25 + random(`${seed}-so${i}`) * 0.5} />
    ))}
  </Svg>
);

/** A street lamp or a bulb flickers now and then. */
export const flicker = (seed: string, f: number) => (random(`${seed}-flk-${Math.floor(f / 3)}`) < 0.05 ? 0.5 : 1);

export type Ctx = { s: StylePreset; f: number; seed: string };

const street = ({ s, f, seed }: Ctx): Place => {
  const c = s.colors;
  const amber = c.highlight;
  const k = flicker(seed, f);
  const lamp = { x: 700, y: 400 };
  const building = (i: number, near: boolean) => {
    const r = (n: string) => random(`${seed}-b${near ? "n" : "f"}${i}-${n}`);
    const w = near ? 260 + r("w") * 120 : 150 + r("w") * 90;
    const x = near ? -B + i * 420 + r("x") * 60 : -B + i * 190 + r("x") * 40;
    const h = near ? 700 + r("h") * 300 : 520 + r("h") * 420;
    const top = 1290 - h;
    const fill = near ? mix(c.bg, INK, 0.45) : mix(c.bg, c.paper, 0.5);
    const cols = near ? 3 : 2;
    const rows = Math.floor((h - 80) / 110);
    return (
      <g key={i}>
        <rect x={x} y={top} width={w} height={h} fill={fill} />
        {near && <rect x={x + w * 0.2} y={top - 50} width={60} height={50} fill={fill} />}
        {Array.from({ length: rows * cols }, (_, j) => {
          const lit = r(`l${j}`);
          if (lit > (near ? 0.22 : 0.3)) return null;
          const col = j % cols;
          const row = Math.floor(j / cols);
          return (
            <rect
              key={j}
              x={x + 26 + col * ((w - 52) / cols)}
              y={top + 50 + row * 110}
              width={(w - 52) / cols - (near ? 40 : 22)}
              height={near ? 44 : 56}
              fill={lit < 0.06 ? c.accent2 : amber}
              opacity={near ? 0.3 : 0.32}
            />
          );
        })}
      </g>
    );
  };
  return {
    weather: "rain",
    ground: 1340,
    light: { ...lamp, color: amber },
    hero: { x: 590, y: 690, w: 220, h: 290, surface: "paper", rotate: -3 },
    layers: [
      { depth: 0.15, node: <Sky id={`${seed}-sky`} top={mix(c.bg, INK, 0.5)} bottom={mix(c.bg, c.paper, 0.7)} stars={20} seed={seed} /> },
      { depth: 0.35, node: <Svg>{Array.from({ length: 9 }, (_, i) => building(i, false))}</Svg> },
      { depth: 0.65, node: <Svg>{Array.from({ length: 4 }, (_, i) => building(i, true))}</Svg> },
      {
        depth: 1,
        stage: true,
        node: (
          <Svg>
            <Fill fill={mix(c.bg, INK, 0.6)} y={1290} />
            <rect x={-B} y={1290} width={W + 2 * B} height={16} fill={mix(c.paper, INK, 0.35)} />
            <Glow id={`${seed}-pool`} x={lamp.x} y={1420} r={360} color={amber} opacity={0.22 * k} />
            <Cone id={`${seed}-cone`} pts={[lamp.x - 34, lamp.x + 34, lamp.y + 10, lamp.x - 280, lamp.x + 280, 1300]} color={amber} opacity={0.3 * k} />
            <rect x={lamp.x - 12} y={lamp.y} width={24} height={1300 - lamp.y} fill={INK} />
            <rect x={lamp.x - 26} y={1260} width={52} height={40} fill={INK} />
            <path d={`M${lamp.x - 40},${lamp.y + 8} L${lamp.x + 40},${lamp.y + 8} L${lamp.x + 26},${lamp.y - 46} L${lamp.x - 26},${lamp.y - 46} Z`} fill={INK} />
            <Glow id={`${seed}-bulb`} x={lamp.x} y={lamp.y} r={190} color={amber} opacity={0.75 * k} />
            <rect x={lamp.x - 22} y={lamp.y} width={44} height={12} rx={6} fill={mix(amber, "#ffffff", 0.5)} opacity={k} />
            {/* the poster pasted on the pole: the hero surface */}
            <g transform="rotate(-3 700 835)">
              <rect x={590} y={690} width={220} height={290} fill={mix("#e8e0c8", c.bg, 0.3)} />
              <rect x={640} y={676} width={120} height={30} fill={mix("#f2ecd8", c.bg, 0.2)} opacity={0.8} transform="rotate(4 700 690)" />
            </g>
          </Svg>
        ),
      },
      {
        depth: 1.3,
        node: (
          <Svg>
            <path d={`M-60,1150 L160,1150 L140,1430 L-40,1430 Z`} fill={INK} />
            <rect x={-80} y={1130} width={260} height={30} rx={8} fill={INK} />
            {Array.from({ length: 5 }, (_, i) => (
              <rect key={i} x={930 + i * 70} y={1040} width={16} height={460} fill={INK} />
            ))}
            <rect x={900} y={1080} width={420} height={14} fill={INK} />
            <ellipse cx={420} cy={1470} rx={150} ry={14} fill={amber} opacity={0.12 * k} />
          </Svg>
        ),
      },
    ],
  };
};

const room = ({ s, seed }: Ctx): Place => {
  const c = s.colors;
  const glow = mix(c.accent2, "#ffffff", 0.35);
  const screen = { x: 310, y: 640, w: 460, h: 360 };
  return {
    weather: "dust",
    ground: 1600,
    light: { x: screen.x + screen.w / 2, y: screen.y + screen.h / 2, color: glow },
    hero: { ...screen, surface: "screen" },
    layers: [
      {
        depth: 0.5,
        node: (
          <Svg>
            <Fill fill={mix(c.bg, c.paper, 0.3)} />
            {Array.from({ length: 16 }, (_, i) => (
              <rect key={i} x={-B + i * 100} y={-B} width={4} height={H + 2 * B} fill="#ffffff" opacity={0.025} />
            ))}
            {/* window with the night outside */}
            <rect x={90} y={260} width={320} height={500} fill={INK} />
            <rect x={110} y={280} width={280} height={460} fill={mix(c.bg, c.accent2, 0.12)} />
            <circle cx={320} cy={360} r={34} fill="#f3efe0" opacity={0.85} />
            {Array.from({ length: 14 }, (_, i) => (
              <rect key={i} x={120 + random(`${seed}-wl${i}`) * 250} y={560 + random(`${seed}-wy${i}`) * 160} width={12} height={16} fill={c.highlight} opacity={0.5} />
            ))}
            <rect x={110} y={600} width={280} height={140} fill={mix(c.bg, INK, 0.4)} opacity={0.7} />
            <rect x={246} y={280} width={10} height={460} fill={INK} />
            <rect x={110} y={505} width={280} height={10} fill={INK} />
            <polygon points="110,740 390,740 600,1300 -60,1300" fill="#dfe6ff" opacity={0.04} />
            {/* the wall of notes: a mind going round in circles */}
            {[
              [720, 300, -4],
              [880, 380, 5],
              [700, 470, 3],
              [900, 560, -6],
            ].map(([x, y, r], i) => (
              <rect key={i} x={x} y={y} width={130} height={100} fill={mix("#e8e0c8", c.bg, 0.55)} transform={`rotate(${r} ${x + 65} ${y + 50})`} />
            ))}
            <polyline points="785,310 945,390 765,480 965,570" fill="none" stroke={c.accent} strokeWidth={3} opacity={0.6} />
          </Svg>
        ),
      },
      {
        depth: 1,
        stage: true,
        node: (
          <Svg>
            <Glow id={`${seed}-screen`} x={540} y={820} r={620} color={glow} opacity={0.26} />
            <rect x={-B} y={1080} width={W + 2 * B} height={40} fill={mix(c.paper, INK, 0.3)} />
            <rect x={-B} y={1120} width={W + 2 * B} height={H} fill={mix(c.bg, INK, 0.5)} />
            <rect x={515} y={1010} width={50} height={74} fill={INK} />
            <ellipse cx={540} cy={1084} rx={110} ry={12} fill={INK} />
            <rect x={screen.x - 22} y={screen.y - 22} width={screen.w + 44} height={screen.h + 44} rx={18} fill={INK} />
            <rect x={screen.x} y={screen.y} width={screen.w} height={screen.h} fill={mix(c.bg, c.accent2, 0.16)} />
            <rect x={370} y={1048} width={330} height={26} rx={6} fill={INK} />
            <path d="M820,1000 h70 v78 h-70 Z M890,1018 q34,0 34,24 q0,24 -34,24" fill={INK} stroke={INK} strokeWidth={8} />
          </Svg>
        ),
      },
    ],
  };
};

const archive = ({ s, f, seed }: Ctx): Place => {
  const c = s.colors;
  const amber = c.highlight;
  const k = flicker(seed, f);
  const tones = [c.paper2, c.muted, c.accent, c.accent2, amber];
  const shelf = (x0: number, w: number, near: boolean) =>
    [220, 420, 620, 820, 1020].map((y, row) => {
      let x = x0;
      const books: React.ReactNode[] = [];
      for (let i = 0; x < x0 + w - 30; i++) {
        const r = (n: string) => random(`${seed}-${x0}-${row}-${i}-${n}`);
        const bw = 18 + r("w") * 26;
        const bh = 110 + r("h") * 60;
        books.push(<rect key={i} x={x} y={y + 170 - bh} width={bw - 3} height={bh} fill={mix(tones[Math.floor(r("c") * tones.length)], c.bg, near ? 0.75 : 0.62)} />);
        x += bw;
      }
      return (
        <g key={row}>
          {books}
          <rect x={x0 - 10} y={y + 170} width={w + 20} height={16} fill={mix(c.bg, INK, 0.3)} />
        </g>
      );
    });
  return {
    weather: "dust",
    ground: 1600,
    light: { x: 790, y: 830, color: amber },
    hero: { x: 300, y: 950, w: 480, h: 170, surface: "paper", text: { x: 552, y: 955, w: 230, h: 160 } },
    layers: [
      {
        depth: 0.4,
        node: (
          <Svg>
            <Fill fill={mix(c.bg, c.paper, 0.2)} />
            {shelf(-200, 420, false)}
            {shelf(300, 480, false)}
            {shelf(860, 440, false)}
          </Svg>
        ),
      },
      {
        depth: 0.75,
        node: (
          <Svg>
            <rect x={-B} y={-B} width={B + 120} height={H + 2 * B} fill={INK} />
            <rect x={970} y={-B} width={B + 120} height={H + 2 * B} fill={INK} />
          </Svg>
        ),
      },
      {
        depth: 1,
        stage: true,
        node: (
          <Svg>
            <rect x={-B} y={1120} width={W + 2 * B} height={30} fill={mix("#5a3e2b", c.bg, 0.5)} />
            <rect x={-B} y={1150} width={W + 2 * B} height={H} fill={mix(c.bg, INK, 0.55)} />
            <Cone id={`${seed}-cone`} pts={[740, 850, 840, 230, 900, 1150]} color={amber} opacity={0.32 * k} />
            <Glow id={`${seed}-pool`} x={560} y={1040} r={420} color={amber} opacity={0.22 * k} />
            {/* the open book: the hero surface */}
            <path d="M290,940 Q420,920 540,950 L540,1130 Q420,1100 290,1120 Z" fill={mix("#efe6cc", c.bg, 0.22)} />
            <path d="M790,940 Q660,920 540,950 L540,1130 Q660,1100 790,1120 Z" fill={mix("#efe6cc", c.bg, 0.3)} />
            <line x1={540} y1={950} x2={540} y2={1130} stroke={mix(c.bg, INK, 0.3)} strokeWidth={4} opacity={0.6} />
            {/* desk lamp */}
            <ellipse cx={900} cy={1120} rx={70} ry={14} fill={INK} />
            <path d="M900,1120 L860,960 L800,860" stroke={INK} strokeWidth={14} fill="none" />
            <path d="M730,880 L860,840 L850,800 L760,820 Z" fill={mix(c.accent2, INK, 0.55)} />
            <Glow id={`${seed}-bulb`} x={795} y={862} r={150} color={amber} opacity={0.7 * k} />
          </Svg>
        ),
      },
    ],
  };
};

const forest = ({ s, seed }: Ctx): Place => {
  const c = s.colors;
  const moon = { x: 760, y: 420 };
  const pine = (x: number, base: number, h: number, w: number, fill: string, key: string) => (
    <g key={key}>
      <rect x={x - w * 0.06} y={base - h * 0.35} width={w * 0.12} height={h * 0.35} fill={fill} />
      {[0, 1, 2, 3].map((i) => {
        const y = base - h * 0.25 - i * h * 0.2;
        const hw = (w / 2) * (1 - i * 0.2);
        return <polygon key={i} points={`${x - hw},${y} ${x + hw},${y} ${x},${y - h * 0.32}`} fill={fill} />;
      })}
    </g>
  );
  return {
    weather: "fog",
    ground: 1330,
    light: { ...moon, color: "#e8ecff" },
    hero: { x: 360, y: 1010, w: 260, h: 110, surface: "paper", rotate: 3, ink: "#efe2c4" },
    layers: [
      {
        depth: 0.12,
        node: (
          <>
            <Sky id={`${seed}-sky`} top={mix(c.bg, INK, 0.45)} bottom={mix(c.bg, c.paper, 0.6)} stars={30} seed={seed} />
            <Svg>
              <Glow id={`${seed}-moonglow`} x={moon.x} y={moon.y} r={360} color="#e8ecff" opacity={0.25} />
              <circle cx={moon.x} cy={moon.y} r={105} fill="#f3efe0" opacity={0.92} />
              <circle cx={moon.x - 30} cy={moon.y - 20} r={18} fill="#d8d3c0" opacity={0.5} />
              <circle cx={moon.x + 34} cy={moon.y + 30} r={12} fill="#d8d3c0" opacity={0.45} />
            </Svg>
          </>
        ),
      },
      {
        depth: 0.35,
        node: <Svg>{Array.from({ length: 12 }, (_, i) => pine(-200 + i * 130 + random(`${seed}-fp${i}`) * 60, 1290, 560 + random(`${seed}-fh${i}`) * 360, 210, mix(c.bg, c.paper, 0.42), `f${i}`))}</Svg>,
      },
      {
        depth: 0.65,
        node: <Svg>{Array.from({ length: 7 }, (_, i) => pine(-150 + i * 230 + random(`${seed}-mp${i}`) * 80, 1320, 820 + random(`${seed}-mh${i}`) * 400, 300, mix(c.bg, INK, 0.3), `m${i}`))}</Svg>,
      },
      {
        depth: 1,
        stage: true,
        node: (
          <Svg>
            <path d={`M${-B},1300 Q540,1250 ${W + B},1310 L${W + B},${H + B} L${-B},${H + B} Z`} fill={mix(c.bg, INK, 0.55)} />
            <path d={`M440,1290 Q540,1285 640,1290 L900,${H} L180,${H} Z`} fill={mix(c.bg, c.paper, 0.18)} />
            {/* a wooden sign: the hero surface */}
            <rect x={478} y={1110} width={22} height={200} fill={mix("#4a3526", INK, 0.4)} />
            <g transform="rotate(3 490 1065)">
              <rect x={360} y={1010} width={260} height={110} fill={mix("#7a5a40", c.bg, 0.45)} />
            </g>
          </Svg>
        ),
      },
      {
        depth: 1.35,
        node: (
          <Svg>
            <path d="M-160,-200 L60,-200 L90,1700 L-160,1700 Z" fill={INK} />
            <path d="M40,520 Q160,470 260,520" stroke={INK} strokeWidth={22} fill="none" />
            <path d="M1010,-200 L1240,-200 L1240,1700 L980,1700 Z" fill={INK} />
            <path d="M1010,380 Q900,340 820,380" stroke={INK} strokeWidth={18} fill="none" />
          </Svg>
        ),
      },
    ],
  };
};

const board = ({ s, f, seed }: Ctx): Place => {
  const c = s.colors;
  const amber = c.highlight;
  const k = flicker(seed, f);
  const cork = mix("#5a4330", c.bg, 0.45);
  const l = (i: number) => [c.accent, c.highlight, c.accent2][i % 3]; // pin colors
  return {
    weather: "dust",
    ground: 1700,
    light: { x: 540, y: 200, color: amber },
    hero: { x: 300, y: 540, w: 480, h: 340, surface: "paper", rotate: -1 },
    layers: [
      {
        depth: 0.5,
        node: (
          <Svg>
            <Fill fill={mix(c.bg, c.paper, 0.22)} />
            <Cone id={`${seed}-cone`} pts={[470, 610, 200, -80, 1160, 1500]} color={amber} opacity={0.16 * k} />
          </Svg>
        ),
      },
      {
        depth: 1,
        stage: true,
        node: (
          <Svg>
            <rect x={60} y={290} width={960} height={980} fill={mix("#2a1f17", c.bg, 0.3)} />
            <rect x={80} y={310} width={920} height={940} fill={cork} />
            {Array.from({ length: 140 }, (_, i) => (
              <circle key={i} cx={90 + random(`${seed}-cx${i}`) * 900} cy={320 + random(`${seed}-cy${i}`) * 920} r={2 + random(`${seed}-cr${i}`) * 3} fill={INK} opacity={0.18} />
            ))}
            {[
              [110, 340, 200, 150, -5],
              [800, 360, 170, 210, 4],
              [120, 930, 230, 170, 3],
              [780, 960, 190, 150, -4],
              [470, 1000, 150, 190, 6],
            ].map(([x, y, w, h, r], i) => (
              <g key={i} transform={`rotate(${r} ${x + w / 2} ${y + h / 2})`}>
                <rect x={x} y={y} width={w} height={h} fill={mix(i % 2 ? "#e8e0c8" : "#cfc6b0", c.bg, 0.45)} />
                {i % 2 ? (
                  <rect x={x + 14} y={y + 14} width={w - 28} height={h * 0.62} fill={mix(c.paper2, INK, 0.35)} />
                ) : (
                  [0, 1, 2, 3].map((l) => <rect key={l} x={x + 18} y={y + 26 + l * 26} width={(w - 36) * (l === 3 ? 0.55 : 1)} height={7} fill={INK} opacity={0.3} />)
                )}
                <circle cx={x + w / 2} cy={y + 10} r={9} fill={l(i)} />
              </g>
            ))}
            <g transform="rotate(-1 540 710)">
              <rect x={300} y={540} width={480} height={340} fill={mix("#e9e1c9", c.bg, 0.28)} />
            </g>
            <Glow id={`${seed}-wash`} x={540} y={640} r={640} color={amber} opacity={0.16 * k} />
          </Svg>
        ),
      },
      {
        depth: 1.2,
        node: (
          <Svg>
            <rect x={537} y={-B} width={6} height={B + 120} fill={INK} />
            <path d="M450,190 L630,190 L585,110 L495,110 Z" fill={INK} />
            <Glow id={`${seed}-bulb`} x={540} y={200} r={170} color={amber} opacity={0.75 * k} />
          </Svg>
        ),
      },
    ],
  };
};

export const PLACES: Record<PlaceName, (ctx: Ctx) => Place> = { street, room, archive, forest, board };
