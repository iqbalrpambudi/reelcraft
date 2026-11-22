// People in a dark-mystery set: a silhouette lit from one side (rim light), or a lit character with skin, hair, clothes
// and a face, toned down to the night. One rig of joints (about 7.5 heads tall, feet at y 0, top of the head at
// y -520) drives both looks, seen from the front, the side (walking, looking) or the back (at a desk).
import React from "react";
import { interpolate } from "remotion";
import type { Expression, FigureKind, FigureLook, FigurePose, HairStyle } from "./names";
import { INK, mix } from "./places";

type Pt = [number, number];
type Part = "skin" | "hair" | "top" | "bottom" | "shoe";
/** Color of each part; a solid look (silhouette, rim, shading) answers the same for every part. */
type Paint = (part: Part) => string;

/** A tapered limb through joints `pts` with widths `w` at each joint, rounded at the joints. */
const Limb: React.FC<{ pts: Pt[]; w: number[]; fill: string }> = ({ pts, w, fill }) => (
  <g fill={fill}>
    {pts.slice(1).map((b, i) => {
      const a = pts[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      const [wa, wb] = [w[i] / 2, w[i + 1] / 2];
      return <polygon key={i} points={`${a[0] + nx * wa},${a[1] + ny * wa} ${b[0] + nx * wb},${b[1] + ny * wb} ${b[0] - nx * wb},${b[1] - ny * wb} ${a[0] - nx * wa},${a[1] - ny * wa}`} />;
    })}
    {pts.map((p, i) => (
      <circle key={`j${i}`} cx={p[0]} cy={p[1]} r={w[i] / 2} />
    ))}
  </g>
);

const along = (from: Pt, angle: number, len: number): Pt => [from[0] + Math.sin(angle) * len, from[1] + Math.cos(angle) * len];

/** Joints for a pose: arms and legs (in drawing order, the far one first), where the head is. */
const rig = (pose: FigurePose, phase: number) => {
  if (pose === "walk" || pose === "side") {
    const p = pose === "walk" ? phase : 0;
    const arm = (q: number): Pt[] => {
      const a = 0.42 * Math.sin(q);
      const sh: Pt = [2, -418];
      const el = along(sh, a, 100);
      return [sh, el, along(el, a + 0.28 + 0.12 * Math.sin(q), 94)];
    };
    const leg = (q: number): Pt[] => {
      const th = 0.4 * Math.sin(q);
      const hip: Pt = [0, -262];
      const knee = along(hip, th, 128);
      return [hip, knee, along(knee, th - (0.08 + 0.42 * Math.max(0, -Math.cos(q))), 122)];
    };
    return { arms: [arm(p + Math.PI), arm(p)], legs: [leg(p), leg(p + Math.PI)] };
  }
  const right: Pt[] =
    pose === "point"
      ? [
          [50, -418],
          [128, -410],
          [204, -420],
        ]
      : [
          [50, -418],
          [64, -322],
          [72, -230],
        ];
  return {
    arms: [
      [
        [-50, -418],
        [-64, -322],
        [-72, -230],
      ] as Pt[],
      right,
    ],
    legs: [
      [
        [-21, -262],
        [-23, -136],
        [-24, -18],
      ] as Pt[],
      [
        [21, -262],
        [23, -136],
        [24, -18],
      ] as Pt[],
    ],
  };
};

const TORSO = {
  person: "M-48,-430 C-58,-420 -56,-380 -46,-340 L-37,-300 C-40,-286 -43,-274 -43,-258 L43,-258 C43,-274 40,-286 37,-300 L46,-340 C56,-380 58,-420 48,-430 Q0,-442 -48,-430 Z",
  hood: "M-52,-430 C-62,-418 -60,-370 -52,-330 L-46,-262 L46,-262 L52,-330 C60,-370 62,-418 52,-430 Q0,-444 -52,-430 Z",
  detective: "M-50,-432 C-62,-420 -60,-370 -52,-330 L-62,-150 L62,-150 L52,-330 C60,-370 62,-420 50,-432 Q0,-446 -50,-432 Z",
};
const TORSO_SIDE = {
  person: "M-22,-432 C-34,-404 -30,-336 -24,-300 L-28,-258 L28,-258 L25,-300 C34,-340 34,-404 22,-432 Q0,-440 -22,-432 Z",
  hood: "M-26,-434 C-38,-404 -34,-336 -30,-300 L-32,-258 L30,-258 L28,-300 C38,-340 38,-404 26,-434 Q0,-442 -26,-434 Z",
  detective: "M-24,-434 C-36,-404 -34,-336 -30,-300 L-46,-150 L36,-150 L30,-300 C38,-340 38,-404 24,-434 Q0,-442 -24,-434 Z",
};

/** Hair (lit people) behind or around the head, front/side view. */
const Hair: React.FC<{ style: HairStyle; side: boolean; fill: string }> = ({ style, side, fill }) => {
  if (style === "bald") return null;
  if (style === "hijab")
    return side ? (
      <path d="M14,-516 C2,-530 -30,-530 -40,-500 C-48,-470 -40,-440 -30,-424 L22,-424 C16,-440 12,-452 10,-470 C8,-490 12,-504 14,-516 Z" fill={fill} />
    ) : (
      <path d="M-36,-470 C-40,-512 -20,-528 0,-528 C20,-528 40,-512 36,-470 C40,-440 30,-424 0,-420 C-30,-424 -40,-440 -36,-470 Z M-20,-484 C-20,-458 20,-458 20,-484 C20,-508 -20,-508 -20,-484 Z" fill={fill} fillRule="evenodd" />
    );
  const long = style === "long";
  if (side)
    return (
      <g fill={fill}>
        <path d={`M24,-500 C20,-524 -6,-528 -24,-516 C-36,-506 -34,-480 -30,${long ? -420 : -462} L-12,${long ? -424 : -466} C-14,-480 -4,-500 24,-500 Z`} />
        {style === "bun" && <circle cx={-26} cy={-516} r={13} />}
      </g>
    );
  return (
    <g fill={fill}>
      <path d={`M-28,-482 C-32,-516 -12,-526 0,-526 C14,-526 32,-516 28,-482 C24,-500 10,-506 0,-504 C-12,-506 -24,-500 -28,-482 Z`} />
      {long && <path d="M-28,-490 C-36,-470 -34,-436 -38,-410 L-24,-414 C-24,-440 -24,-466 -22,-484 Z M28,-490 C36,-470 34,-436 38,-410 L24,-414 C24,-440 24,-466 22,-484 Z" />}
      {style === "bun" && <circle cx={0} cy={-530} r={14} />}
    </g>
  );
};

/** Eyes, brows and mouth for a lit face. */
const Face: React.FC<{ side: boolean; expression: Expression; ink: string }> = ({ side, expression, ink }) => {
  const brow = { neutral: 0, serious: 4, worried: -5, surprised: -6, smile: 0 }[expression];
  const mouth = {
    neutral: "M-7,-461 L7,-461",
    serious: "M-8,-460 L8,-461",
    worried: "M-7,-459 Q0,-465 7,-459",
    surprised: "",
    smile: "M-8,-463 Q0,-456 8,-463",
  }[expression];
  if (side)
    return (
      <g stroke={ink} strokeWidth={3} strokeLinecap="round" fill="none">
        <ellipse cx={14} cy={-487} rx={2.6} ry={3.6} fill={ink} stroke="none" />
        <path d={`M8,${-497 + brow * 0.3} L20,${-497 - brow * 0.4}`} />
        {expression === "surprised" ? <ellipse cx={20} cy={-462} rx={3} ry={4} fill={ink} stroke="none" /> : <path d="M15,-462 L23,-462" />}
      </g>
    );
  return (
    <g stroke={ink} strokeWidth={3} strokeLinecap="round" fill="none">
      {[-1, 1].map((k) => (
        <g key={k}>
          <ellipse cx={k * 10} cy={-486} rx={3} ry={expression === "surprised" ? 4.6 : 3.8} fill={ink} stroke="none" />
          <path d={`M${k * 4},${-496 + brow} L${k * 16},${-496 - brow * 0.4}`} />
        </g>
      ))}
      {expression === "surprised" ? <ellipse cx={0} cy={-461} rx={4} ry={5} fill={ink} stroke="none" /> : <path d={mouth} />}
    </g>
  );
};

type BodyProps = { kind: FigureKind; pose: FigurePose; phase: number; paint: Paint; lit?: { hair: HairStyle; expression: Expression; ink: string } };

/** Seen from behind at a desk: head and shoulders, the rest out of frame. */
const Back: React.FC<BodyProps> = ({ kind, paint, lit }) => (
  <g>
    <path d="M-150,240 L-150,0 C-152,-120 -140,-190 -96,-212 Q0,-232 96,-212 C140,-190 152,-120 150,0 L150,240 Z" fill={paint("top")} />
    <rect x={-22} y={-246} width={44} height={42} fill={paint("skin")} />
    {kind === "hood" ? (
      <path d="M-74,-206 C-84,-300 -62,-372 0,-378 C62,-372 84,-300 74,-206 Q0,-196 -74,-206 Z" fill={paint("top")} />
    ) : (
      <>
        {lit && <ellipse cx={-45} cy={-300} rx={7} ry={11} fill={paint("skin")} />}
        {lit && <ellipse cx={45} cy={-300} rx={7} ry={11} fill={paint("skin")} />}
        <ellipse cx={0} cy={-300} rx={46} ry={58} fill={lit && lit.hair !== "bald" ? paint("hair") : paint("skin")} />
        {lit?.hair === "long" && <path d="M-46,-310 C-54,-250 -62,-200 -58,-166 Q0,-146 58,-166 C62,-200 54,-250 46,-310 Z" fill={paint("hair")} />}
      </>
    )}
    {kind === "detective" && (
      <g fill={paint("top")}>
        <ellipse cx={0} cy={-344} rx={86} ry={13} />
        <path d="M-48,-344 L-42,-410 Q0,-398 42,-410 L48,-344 Z" />
      </g>
    )}
  </g>
);

const Body: React.FC<BodyProps> = (props) => {
  const { kind, pose, phase, paint, lit } = props;
  if (pose === "back") return <Back {...props} />;
  const side = pose === "walk" || pose === "side";
  const { arms, legs } = rig(pose, phase);
  const coat = kind === "detective";
  const sleeve = paint("top");
  const foot = (pts: Pt[], key: number) => {
    const [x, y] = pts[2];
    return <ellipse key={`f${key}`} cx={side ? x + 12 : x + (x < 0 ? -6 : 6)} cy={y + 9} rx={side ? 22 : 17} ry={9} fill={paint("shoe")} />;
  };
  const leg = (pts: Pt[], i: number) => (
    <g key={`l${i}`}>
      <Limb pts={pts} w={[44, 30, 18]} fill={paint("bottom")} />
      {foot(pts, i)}
    </g>
  );
  const arm = (pts: Pt[], i: number) => (
    <g key={`a${i}`}>
      <Limb pts={pts} w={kind === "hood" ? [30, 25, 20] : [26, 20, 16]} fill={sleeve} />
      <circle cx={pts[2][0] + (pts[2][0] - pts[1][0]) * 0.14} cy={pts[2][1] + (pts[2][1] - pts[1][1]) * 0.14} r={10} fill={paint("skin")} />
    </g>
  );
  const headX = side ? 6 : 0;
  return (
    <g>
      {side && arm(arms[0], 0)}
      {legs.map(leg)}
      <path d={(side ? TORSO_SIDE : TORSO)[kind]} fill={paint("top")} />
      {coat && !side && lit && <path d="M-6,-430 L0,-300 L6,-430 Z" fill={paint("bottom")} />}
      {side ? arm(arms[1], 1) : arms.map(arm)}
      <rect x={-11} y={-458} width={22} height={32} fill={paint("skin")} />
      {kind === "hood" ? (
        <>
          {lit && <ellipse cx={headX} cy={-484} rx={25} ry={32} fill={paint("skin")} />}
          <path
            d={
              side && lit
                ? "M2,-446 C8,-470 12,-502 2,-526 C-12,-542 -36,-538 -46,-504 C-54,-476 -48,-446 -36,-428 L8,-430 Z"
                : side
                ? "M34,-470 C40,-512 20,-536 -4,-536 C-34,-534 -46,-502 -40,-452 L-30,-428 L18,-432 L14,-452 C20,-462 24,-470 34,-470 Z"
                : "M-42,-440 C-50,-500 -32,-536 0,-538 C32,-536 50,-500 42,-440 L34,-428 L-34,-428 Z M-21,-484 C-21,-458 21,-458 21,-484 C21,-506 -21,-506 -21,-484 Z"
            }
            fill={paint("top")}
            fillRule="evenodd"
          />
          {!lit && !side && <ellipse cx={0} cy={-482} rx={21} ry={24} fill={paint("top")} />}
        </>
      ) : (
        <>
          <ellipse cx={headX} cy={-484} rx={side ? 24 : 26} ry={33} fill={paint("skin")} />
          {side && <circle cx={29} cy={-482} r={5} fill={paint("skin")} />}
          {lit && <Hair style={lit.hair} side={side} fill={paint("hair")} />}
        </>
      )}
      {coat && (
        <g fill={paint("top")}>
          <ellipse cx={headX} cy={-510} rx={side ? 44 : 46} ry={8} />
          <path d={side ? "M-20,-510 L-16,-548 Q4,-542 24,-548 L28,-510 Z" : "M-28,-510 L-24,-548 Q0,-540 24,-548 L28,-510 Z"} />
        </g>
      )}
      {lit && <Face side={side} expression={lit.expression} ink={lit.ink} />}
    </g>
  );
};

export type FigureProps = {
  kind: FigureKind;
  pose: FigurePose;
  look: FigureLook;
  /** Lit look only. */
  colors: { skin: string; hair: string; top: string; bottom: string };
  hair: HairStyle;
  expression: Expression;
  /** Feet position in frame px, and the height of a standing figure in px. */
  x: number;
  y: number;
  h: number;
  toX?: number;
  flip: boolean;
  eyes: boolean;
  /** The night the lit look is toned down to. */
  night: string;
  /** Rim light: its color and the side it comes from (-1 left, 1 right). */
  rim: string;
  side: number;
  /** Frames since the figure appeared, and how many it has until the scene ends. */
  t: number;
  frames: number;
  id: string;
};

export const Figure: React.FC<FigureProps> = ({ kind, pose, look, colors, hair, expression, x, y, h, toX, flip, eyes, night, rim, side, t, frames, id }) => {
  if (t < 0) return null;
  const walking = pose === "walk" && toX !== undefined;
  const u = walking ? interpolate(t, [0, Math.max(1, frames)], [0, 1], { extrapolateRight: "clamp" }) : 0;
  const cx = walking ? x + (toX - x) * u : x;
  const facing = walking ? Math.sign(toX - x) || 1 : flip ? -1 : 1;
  const phase = t / 4.2;
  const bob = walking ? -Math.abs(Math.cos(phase)) * 7 : 0;
  const breath = pose === "walk" ? 1 : 1 + Math.sin(t / 18) * 0.006;
  const k = h / 520;
  const opacity = interpolate(t, [0, 10], [0, 1], { extrapolateRight: "clamp" });
  const rimSide = side * facing; // in the figure's own (possibly flipped) coordinates
  const solid = (fill: string): Paint => () => fill;
  const tone = (c: string) => mix(c, night, 0.3);
  const lit = look === "lit";
  const paint: Paint = lit ? (part) => (part === "shoe" ? "#15161c" : tone(colors[part])) : solid(INK);
  const body = { kind, pose, phase };
  return (
    <g opacity={opacity}>
      {pose !== "back" && <ellipse cx={cx} cy={y + 4} rx={h * 0.11} ry={h * 0.018} fill="#000000" opacity={0.45} />}
      <g transform={`translate(${cx} ${y + bob}) scale(${k * facing} ${k * breath})`}>
        <defs>
          <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={6} />
          </filter>
          <linearGradient id={`${id}-shade`} gradientUnits="userSpaceOnUse" x1={rimSide * 70} y1={0} x2={-rimSide * 70} y2={0}>
            <stop offset="0" stopColor="#000000" stopOpacity={0} />
            <stop offset="1" stopColor="#000000" stopOpacity={0.42} />
          </linearGradient>
          {lit && (
            <mask id={`${id}-body`}>
              <Body {...body} paint={solid("#ffffff")} />
            </mask>
          )}
        </defs>
        <g filter={`url(#${id}-glow)`} opacity={0.55} transform={`translate(${rimSide * 5} 0)`}>
          <Body {...body} paint={solid(rim)} />
        </g>
        <g transform={`translate(${rimSide * 3.5} 0)`}>
          <Body {...body} paint={solid(rim)} />
        </g>
        <Body {...body} paint={paint} lit={lit ? { hair, expression, ink: "#1b1512" } : undefined} />
        {lit && <rect x={-260} y={-620} width={520} height={900} fill={`url(#${id}-shade)`} mask={`url(#${id}-body)`} />}
        {eyes && !lit && pose !== "back" && (
          <g>
            {(pose === "walk" || pose === "side" ? [16] : [-10, 10]).map((ex) => (
              <g key={ex}>
                <circle cx={ex} cy={-484} r={12} fill={rim} opacity={0.35} />
                <circle cx={ex} cy={-484} r={4} fill="#fff6dc" />
              </g>
            ))}
          </g>
        )}
      </g>
    </g>
  );
};
