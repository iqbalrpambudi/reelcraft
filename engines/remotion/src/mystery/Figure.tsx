// People in a dark-mystery set, drawn like flat stock-vector characters: a big head (about 5 heads tall), hair as one
// shape with a fringe, a face with ears, brows, nose and blush, a T-shirt with flared short sleeves (or a trench coat, a
// hoodie), thin skin arms with mitten hands, straight trousers and flat shoes. No outlines. The same shapes painted in
// one dark color make the silhouette. Feet at y 0, top of the head at y -TALL; seen from the front, the side (walking,
// in profile) or the back (at a desk).
import React from "react";
import { interpolate } from "remotion";
import type { Expression, FigureKind, FigureLook, FigurePose, HairStyle } from "./names";
import { INK, mix } from "./places";

type Pt = [number, number];
type Part = "skin" | "hair" | "top" | "bottom" | "shoe";
/** Color of each part; a solid look (silhouette, rim, shading) answers the same for every part. */
type Paint = (part: Part) => string;
type Lit = { hair: HairStyle; expression: Expression; skin: string };
type BodyProps = { kind: FigureKind; pose: FigurePose; phase: number; paint: Paint; lit?: Lit };

const along = (from: Pt, angle: number, len: number): Pt => [
  from[0] + Math.sin(angle) * len,
  from[1] + Math.cos(angle) * len,
];

/** A tapered limb through joints `pts` with widths `w`, rounded at the joints; `cap: false` leaves the end square. */
const Limb: React.FC<{ pts: Pt[]; w: number[]; fill: string; cap?: boolean }> = ({ pts, w, fill, cap = true }) => (
  <g fill={fill}>
    {pts.slice(1).map((b, i) => {
      const a = pts[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      const [wa, wb] = [w[i] / 2, w[i + 1] / 2];
      return (
        <polygon
          key={i}
          points={`${a[0] + nx * wa},${a[1] + ny * wa} ${b[0] + nx * wb},${b[1] + ny * wb} ${b[0] - nx * wb},${b[1] - ny * wb} ${a[0] - nx * wa},${a[1] - ny * wa}`}
        />
      );
    })}
    {pts.map((p, i) => (cap || i < pts.length - 1 ? <circle key={`j${i}`} cx={p[0]} cy={p[1]} r={w[i] / 2} /> : null))}
  </g>
);

/** A mitten hand past the wrist, pointing the way the forearm does. */
const Hand: React.FC<{ elbow: Pt; wrist: Pt; fill: string }> = ({ elbow, wrist, fill }) => {
  const a = Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]);
  const deg = (a * 180) / Math.PI;
  return (
    <g transform={`translate(${wrist[0]} ${wrist[1]}) rotate(${deg})`} fill={fill}>
      <ellipse cx={12} cy={0} rx={14} ry={9} />
      <ellipse cx={6} cy={-8} rx={7} ry={4} transform="rotate(-30 6 -8)" />
    </g>
  );
};

/** An arm: skin with a sleeve over the top (short for a T-shirt, all the way for a coat or a hoodie). */
const Arm: React.FC<{ pts: Pt[]; long: boolean; paint: Paint }> = ({ pts, long, paint }) => {
  const [sh, el, wr] = pts;
  const cuff: Pt = [sh[0] + (el[0] - sh[0]) * 0.55, sh[1] + (el[1] - sh[1]) * 0.55];
  return (
    <g>
      <Limb pts={pts} w={[20, 17, 13]} fill={paint("skin")} />
      <Hand elbow={el} wrist={wr} fill={paint("skin")} />
      {long ? (
        <Limb pts={[sh, el, wr]} w={[34, 28, 24]} fill={paint("top")} cap={false} />
      ) : (
        <Limb pts={[sh, cuff]} w={[38, 36]} fill={paint("top")} cap={false} />
      )}
    </g>
  );
};

/** Trousers to the ankle, an ankle of skin, a flat shoe pointing `toe` (-1 left, 1 right). */
const Leg: React.FC<{ pts: Pt[]; toe: number; paint: Paint }> = ({ pts, toe, paint }) => {
  const ankle = pts[2];
  const foot: Pt = [ankle[0], ankle[1] + 14];
  return (
    <g>
      <Limb pts={[ankle, foot]} w={[14, 14]} fill={paint("skin")} cap={false} />
      <Limb pts={pts} w={[52, 38, 28]} fill={paint("bottom")} cap={false} />
      <path
        d={`M${foot[0] - 9 * toe},${foot[1] - 10} C${foot[0] + 14 * toe},${foot[1] - 12} ${foot[0] + 30 * toe},${foot[1] - 4} ${foot[0] + 32 * toe},${foot[1] + 4} L${foot[0] - 12 * toe},${foot[1] + 4} Z`}
        fill={paint("shoe")}
      />
    </g>
  );
};

// Front view landmarks: shoulders at y -424, the shirt hem at -300, the crotch at -250, knees -130, ankles -22.
const SHIRT =
  "M-50,-426 C-60,-420 -62,-404 -58,-380 L-46,-300 Q0,-292 46,-300 L58,-380 C62,-404 60,-420 50,-426 Q0,-440 -50,-426 Z";
const HOODIE =
  "M-54,-428 C-64,-420 -66,-400 -60,-376 L-50,-286 Q0,-278 50,-286 L60,-376 C66,-400 64,-420 54,-428 Q0,-442 -54,-428 Z";
const COAT =
  "M-54,-430 C-66,-420 -66,-396 -60,-370 L-66,-140 Q0,-128 66,-140 L60,-370 C66,-396 66,-420 54,-430 Q0,-444 -54,-430 Z";
// Side view: the chest forward (+x), the back straight.
const SHIRT_SIDE = "M-24,-428 C-34,-400 -32,-340 -28,-298 L30,-298 C36,-340 36,-400 22,-428 Q0,-436 -24,-428 Z";
const COAT_SIDE =
  "M-26,-430 C-36,-400 -36,-340 -36,-300 L-48,-140 L40,-140 L32,-300 C38,-340 38,-400 24,-430 Q0,-438 -26,-430 Z";

// Proportions of a flat explainer character, about 5 heads tall: the body is drawn 12 % wider (WIDE), the upper body
// sits LIFT lower on shorter legs (UP), and the head is drawn a size up from the chin (HEAD, evenly 1.35 after WIDE).
const WIDE = 1.12;
const LIFT = 40;
const UP = `translate(0 ${LIFT})`;
const HEAD_SCALE = 1.35;
const HEAD = `translate(0 -446) scale(${HEAD_SCALE / WIDE} ${HEAD_SCALE}) translate(0 446)`;
/** Top of the head above the feet, in body units (a figure `h` px tall is scaled by h / TALL). */
const TALL = 446 + 74 * HEAD_SCALE - LIFT;
const FACE =
  "M-24,-488 C-25,-466 -18,-448 -4,-444 Q0,-443 4,-444 C18,-448 25,-466 24,-488 C23,-510 12,-520 0,-520 C-12,-520 -23,-510 -24,-488 Z";
const FACE_SIDE =
  "M-18,-498 C-20,-470 -14,-452 0,-446 L12,-445 C18,-446 20,-452 19,-458 L23,-462 L21,-467 C25,-471 27,-477 24,-481 L22,-488 C23,-508 10,-520 -2,-520 C-14,-519 -18,-510 -18,-498 Z";

/** Hair behind the head (long hair, a hijab's drape) or over it (fringe, cap of hair). */
const Hair: React.FC<{ style: HairStyle; side: boolean; layer: "back" | "front"; fill: string }> = ({
  style,
  side,
  layer,
  fill,
}) => {
  if (style === "bald") return null;
  if (side) {
    if (layer === "back")
      return style === "long" || style === "hijab" ? (
        <path d="M-2,-522 C-26,-520 -36,-496 -34,-470 C-34,-446 -36,-428 -30,-412 L-2,-416 Z" fill={fill} />
      ) : null;
    if (style === "hijab")
      return (
        <path
          d="M8,-452 C14,-472 16,-500 6,-520 C-8,-536 -34,-532 -40,-500 C-46,-470 -40,-440 -32,-420 L12,-424 Z"
          fill={fill}
        />
      );
    return (
      <g fill={fill}>
        <path d="M22,-500 C20,-522 -4,-530 -18,-516 C-26,-506 -26,-484 -20,-466 L-10,-470 C-10,-484 -4,-494 8,-496 C12,-500 18,-500 22,-500 Z" />
        {style === "bun" && <circle cx={-20} cy={-520} r={12} />}
      </g>
    );
  }
  if (layer === "back") {
    if (style === "long")
      return (
        <path
          d="M-31,-494 C-34,-526 34,-526 31,-494 C34,-462 36,-430 32,-402 L-32,-402 C-36,-430 -34,-462 -31,-494 Z"
          fill={fill}
        />
      );
    if (style === "hijab")
      return (
        <path
          d="M-33,-486 C-36,-526 36,-526 33,-486 C38,-452 46,-430 44,-412 L-44,-412 C-46,-430 -38,-452 -33,-486 Z"
          fill={fill}
        />
      );
    return null;
  }
  if (style === "hijab")
    return (
      <path
        d="M-33,-486 C-36,-526 36,-526 33,-486 C36,-460 30,-438 16,-432 L-16,-432 C-30,-438 -36,-460 -33,-486 Z M-20,-480 C-20,-458 -10,-448 0,-448 C10,-448 20,-458 20,-480 C20,-500 10,-510 0,-510 C-10,-510 -20,-500 -20,-480 Z"
        fill={fill}
        fillRule="evenodd"
      />
    );
  return (
    <g fill={fill}>
      {/* a cap of hair with a side-swept fringe */}
      <path d="M-27,-482 C-31,-514 -12,-528 4,-526 C22,-524 30,-508 27,-486 C20,-498 8,-502 -4,-500 C-10,-494 -18,-488 -22,-476 Z" />
      {style === "bun" && <circle cx={0} cy={-530} r={13} />}
    </g>
  );
};

/** Eyes, brows, nose, mouth and blush. */
const Face: React.FC<{ side: boolean; expression: Expression; skin: string }> = ({ side, expression, skin }) => {
  const ink = "#241a16";
  const nose = mix(skin, "#000000", 0.28);
  const blush = mix(skin, "#e0604a", 0.55);
  const brow = { neutral: 0, serious: 3, worried: -4, surprised: -5, smile: -1 }[expression];
  const mouth = (x: number) =>
    expression === "smile" ? (
      <path d={`M${x - 7},-462 Q${x},-452 ${x + 7},-462 Z`} fill={ink} />
    ) : expression === "surprised" ? (
      <ellipse cx={x} cy={-459} rx={3.5} ry={4.5} fill={ink} />
    ) : (
      <path
        d={expression === "worried" ? `M${x - 6},-457 Q${x},-463 ${x + 6},-457` : `M${x - 6},-460 L${x + 6},-460`}
        stroke={mix(skin, "#000000", 0.45)}
        strokeWidth={2.6}
        strokeLinecap="round"
        fill="none"
      />
    );
  if (side)
    return (
      <g>
        <ellipse cx={8} cy={-468} rx={5} ry={3.5} fill={blush} opacity={0.5} />
        <ellipse cx={11} cy={-484} rx={2.6} ry={3.2} fill={ink} />
        <path
          d={`M6,${-493 + brow * 0.4} Q11,${-496 - brow * 0.3} 16,${-493 - brow * 0.4}`}
          stroke={ink}
          strokeWidth={2.4}
          strokeLinecap="round"
          fill="none"
        />
        {mouth(15)}
      </g>
    );
  return (
    <g>
      {[-1, 1].map((k) => (
        <g key={k}>
          <ellipse cx={k * 13} cy={-469} rx={5} ry={3.5} fill={blush} opacity={0.5} />
          <ellipse cx={k * 9} cy={-482} rx={2.8} ry={expression === "surprised" ? 4.2 : 3.4} fill={ink} />
          <path
            d={`M${k * 4},${-492 + brow} Q${k * 9},${-495 - brow * 0.2} ${k * 14},${-492 - brow * 0.5}`}
            stroke={ink}
            strokeWidth={2.4}
            strokeLinecap="round"
            fill="none"
          />
        </g>
      ))}
      <path d="M1,-481 Q4,-473 0,-471" stroke={nose} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      {mouth(0)}
    </g>
  );
};

const FEDORA = (side: boolean, fill: string, band: string | null) => (
  <g>
    <ellipse cx={side ? 2 : 0} cy={-508} rx={side ? 40 : 42} ry={side ? 5 : 7} fill={fill} />
    <path
      d={side ? "M-20,-508 L-16,-542 Q2,-536 22,-542 L26,-508 Z" : "M-25,-508 L-21,-542 Q0,-534 21,-542 L25,-508 Z"}
      fill={fill}
    />
    {band && <rect x={side ? -19 : -24} y={-516} width={side ? 44 : 48} height={6} fill={band} />}
  </g>
);

/** A hood up: round behind the head, framing the face. */
const HOOD = (side: boolean) =>
  side
    ? "M10,-450 C16,-472 18,-504 8,-526 C-6,-542 -34,-540 -44,-506 C-52,-476 -46,-446 -34,-426 L14,-428 Z"
    : "M-38,-484 C-40,-528 40,-528 38,-484 C40,-456 36,-436 30,-424 L-30,-424 C-36,-436 -40,-456 -38,-484 Z M-21,-478 C-21,-456 -10,-446 0,-446 C10,-446 21,-456 21,-478 C21,-500 10,-510 0,-510 C-10,-510 -21,-500 -21,-478 Z";

/** Joints: arms and legs, the far one first. */
const rig = (pose: FigurePose, phase: number): { arms: Pt[][]; legs: Pt[][] } => {
  if (pose === "walk" || pose === "side") {
    const p = pose === "walk" ? phase : 0;
    const arm = (q: number): Pt[] => {
      const a = 0.42 * Math.sin(q);
      const sh: Pt = [0, -414];
      const el = along(sh, a, 80);
      return [sh, el, along(el, a + 0.3 + 0.15 * Math.sin(q), 70)];
    };
    const leg = (q: number): Pt[] => {
      const th = 0.38 * Math.sin(q);
      const hip: Pt = [0, -272 + LIFT];
      const knee = along(hip, th, 104);
      return [hip, knee, along(knee, th - (0.06 + 0.42 * Math.max(0, -Math.cos(q))), 100)];
    };
    return { arms: [arm(p + Math.PI), arm(p)], legs: [leg(p), leg(p + Math.PI)] };
  }
  const right: Pt[] =
    pose === "point"
      ? [
          [48, -414],
          [122, -404],
          [194, -414],
        ]
      : [
          [48, -414],
          [66, -340],
          [62, -272],
        ];
  return {
    arms: [
      [
        [-48, -414],
        [-66, -340],
        [-62, -272],
      ],
      right,
    ],
    legs: [
      [
        [-22, -280 + LIFT],
        [-28, -115],
        [-34, -24],
      ],
      [
        [22, -280 + LIFT],
        [28, -115],
        [34, -24],
      ],
    ],
  };
};

/** Seen from behind at a desk: head and shoulders, the rest out of frame. */
const Back: React.FC<BodyProps> = ({ kind, paint, lit }) => (
  <g>
    <path
      d="M-160,240 L-158,-20 C-160,-120 -150,-186 -104,-210 Q0,-230 104,-210 C150,-186 160,-120 158,-20 L160,240 Z"
      fill={paint("top")}
    />
    <path d="M-24,-250 L24,-250 L28,-204 Q0,-196 -28,-204 Z" fill={paint("skin")} />
    {kind === "hood" ? (
      <path d="M-76,-200 C-90,-300 -66,-376 0,-380 C66,-376 90,-300 76,-200 Q0,-188 -76,-200 Z" fill={paint("top")} />
    ) : (
      <>
        <ellipse cx={-48} cy={-296} rx={8} ry={14} fill={paint("skin")} />
        <ellipse cx={48} cy={-296} rx={8} ry={14} fill={paint("skin")} />
        <ellipse cx={0} cy={-304} rx={50} ry={62} fill={!lit || lit.hair !== "bald" ? paint("hair") : paint("skin")} />
        {lit?.hair === "long" && (
          <path
            d="M-50,-310 C-58,-250 -66,-196 -62,-160 Q0,-140 62,-160 C66,-196 58,-250 50,-310 Z"
            fill={paint("hair")}
          />
        )}
        {lit?.hair === "hijab" && (
          <path
            d="M-52,-300 C-60,-240 -80,-200 -96,-190 Q0,-170 96,-190 C80,-200 60,-240 52,-300 Z"
            fill={paint("hair")}
          />
        )}
        {lit?.hair === "bun" && <circle cx={0} cy={-372} r={22} fill={paint("hair")} />}
      </>
    )}
    {kind === "detective" && (
      <g fill={paint("top")}>
        <ellipse cx={0} cy={-350} rx={90} ry={14} />
        <path d="M-50,-350 L-44,-418 Q0,-406 44,-418 L50,-350 Z" />
      </g>
    )}
  </g>
);

const Body: React.FC<BodyProps> = (props) => {
  const { kind, pose, phase, paint, lit } = props;
  if (pose === "back") return <Back {...props} />;
  const side = pose === "walk" || pose === "side";
  const { arms, legs } = rig(pose, phase);
  const long = kind !== "person"; // a coat or a hoodie has long sleeves
  const hair = kind === "person" ? (lit?.hair ?? "short") : null;
  const shade = (c: string, k: number) => (lit ? mix(c, "#000000", k) : c);
  const top = paint("top");
  return (
    <g transform={`scale(${WIDE} 1)`}>
      {side && (
        <g transform={UP}>
          <Arm pts={arms[0]} long={long} paint={paint} />
        </g>
      )}
      {legs.map((pts, i) => (
        <Leg key={i} pts={pts} toe={side ? 1 : i ? 1 : -1} paint={paint} />
      ))}
      <g transform={UP}>
      {!side && <path d="M-46,-304 L46,-304 L44,-266 L-44,-266 Z" fill={paint("bottom")} />}
      {/* long hair and a hijab's drape fall behind the shoulders */}
      {hair && (
        <g transform={HEAD}>
          <Hair style={hair} side={side} layer="back" fill={paint("hair")} />
        </g>
      )}
      <path
        d={
          side
            ? kind === "detective"
              ? COAT_SIDE
              : SHIRT_SIDE
            : kind === "detective"
              ? COAT
              : kind === "hood"
                ? HOODIE
                : SHIRT
        }
        fill={top}
      />
      {lit && kind === "detective" && !side && (
        <g>
          <path d="M-14,-428 L0,-372 L14,-428 Z" fill="#d9d2c2" />
          <path
            d="M-14,-428 L-26,-400 L-4,-360 L0,-372 Z M14,-428 L26,-400 L4,-360 L0,-372 Z"
            fill={shade(top, 0.18)}
          />
          <rect x={-62} y={-300} width={124} height={10} fill={shade(top, 0.25)} />
          <path d="M0,-360 L0,-140" stroke={shade(top, 0.3)} strokeWidth={2.5} />
        </g>
      )}
      {lit && kind === "hood" && !side && (
        <path d="M-22,-300 Q0,-296 22,-300 L20,-336 Q0,-340 -20,-336 Z" fill={shade(top, 0.15)} />
      )}
      {side ? (
        <Arm pts={arms[1]} long={long} paint={paint} />
      ) : (
        arms.map((pts, i) => <Arm key={i} pts={pts} long={long} paint={paint} />)
      )}
      {/* neck, with the jaw's shadow on it */}
      <path d="M-11,-454 L11,-454 L13,-424 Q0,-418 -13,-424 Z" fill={paint("skin")} />
      {lit && <path d="M-11,-452 Q0,-436 11,-452 L11,-444 Q0,-430 -11,-444 Z" fill={shade(lit.skin, 0.18)} />}
      {lit && kind === "person" && !side && <path d="M-14,-427 Q0,-410 14,-427 Z" fill={paint("skin")} />}
      <g transform={HEAD}>
        {!side && <ellipse cx={-24} cy={-482} rx={5.5} ry={8} fill={paint("skin")} />}
        {!side && <ellipse cx={24} cy={-482} rx={5.5} ry={8} fill={paint("skin")} />}
        <path d={side ? FACE_SIDE : FACE} fill={paint("skin")} />
        {side && <ellipse cx={-6} cy={-482} rx={5} ry={8} fill={paint("skin")} />}
        {kind === "detective" && (
          <path
            d={
              side
                ? "M22,-500 C20,-520 -8,-526 -20,-512 C-24,-500 -22,-488 -18,-478 L-8,-482 C-8,-492 0,-500 22,-500 Z"
                : "M-26,-484 C-28,-510 -10,-518 0,-516 C10,-518 28,-510 26,-484 C18,-496 -18,-496 -26,-484 Z"
            }
            fill={paint("hair")}
          />
        )}
        {hair && <Hair style={hair} side={side} layer="front" fill={paint("hair")} />}
        {kind === "hood" && <path d={HOOD(side)} fill={top} fillRule="evenodd" />}
        {kind === "hood" && !lit && !side && <ellipse cx={0} cy={-478} rx={21} ry={32} fill={top} />}
        {kind === "detective" && FEDORA(side, top, lit ? shade(top, 0.35) : null)}
        {lit && <Face side={side} expression={lit.expression} skin={lit.skin} />}
      </g>
      </g>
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

export const Figure: React.FC<FigureProps> = ({
  kind,
  pose,
  look,
  colors,
  hair,
  expression,
  x,
  y,
  h,
  toX,
  flip,
  eyes,
  night,
  rim,
  side,
  t,
  frames,
  id,
}) => {
  if (t < 0) return null;
  const walking = pose === "walk" && toX !== undefined;
  const u = walking ? interpolate(t, [0, Math.max(1, frames)], [0, 1], { extrapolateRight: "clamp" }) : 0;
  const cx = walking ? x + (toX - x) * u : x;
  const facing = walking ? Math.sign(toX - x) || 1 : flip ? -1 : 1;
  const phase = t / 4.2;
  const bob = walking ? -Math.abs(Math.cos(phase)) * 6 : 0;
  const breath = pose === "walk" ? 1 : 1 + Math.sin(t / 18) * 0.006;
  const k = h / TALL;
  const opacity = interpolate(t, [0, 10], [0, 1], { extrapolateRight: "clamp" });
  const rimSide = side * facing; // in the figure's own (possibly flipped) coordinates
  const solid =
    (fill: string): Paint =>
    () =>
      fill;
  const tone = (c: string) => mix(c, night, 0.22);
  const lit = look === "lit";
  const paint: Paint = lit ? (part) => (part === "shoe" ? "#1b1c24" : tone(colors[part])) : solid(INK);
  const body = { kind, pose, phase };
  return (
    <g opacity={opacity}>
      {pose !== "back" && <ellipse cx={cx} cy={y + 6} rx={h * 0.13} ry={h * 0.016} fill="#000000" opacity={0.45} />}
      <g transform={`translate(${cx} ${y + bob}) scale(${k * facing} ${k * breath})`}>
        <defs>
          <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={6} />
          </filter>
          <linearGradient
            id={`${id}-shade`}
            gradientUnits="userSpaceOnUse"
            x1={rimSide * 60}
            y1={0}
            x2={-rimSide * 60}
            y2={0}
          >
            <stop offset="0" stopColor="#000000" stopOpacity={0} />
            <stop offset="1" stopColor="#000000" stopOpacity={0.3} />
          </linearGradient>
          {lit && (
            <mask id={`${id}-body`}>
              <Body {...body} paint={solid("#ffffff")} />
            </mask>
          )}
        </defs>
        <g filter={`url(#${id}-glow)`} opacity={0.5} transform={`translate(${rimSide * 5} 0)`}>
          <Body {...body} paint={solid(rim)} />
        </g>
        <g transform={`translate(${rimSide * 3} 0)`}>
          <Body {...body} paint={solid(rim)} />
        </g>
        <Body {...body} paint={paint} lit={lit ? { hair, expression, skin: tone(colors.skin) } : undefined} />
        {lit && (
          <rect x={-260} y={-620} width={520} height={900} fill={`url(#${id}-shade)`} mask={`url(#${id}-body)`} />
        )}
        {eyes && !lit && pose !== "back" && (
          <g>
            {(pose === "walk" || pose === "side" ? [12] : [-9, 9]).map((ex) => (
              <g key={ex}>
                <circle cx={ex * HEAD_SCALE} cy={LIFT - 446 - 44 * HEAD_SCALE} r={12} fill={rim} opacity={0.35} />
                <circle cx={ex * HEAD_SCALE} cy={LIFT - 446 - 44 * HEAD_SCALE} r={4.2} fill="#fff6dc" />
              </g>
            ))}
          </g>
        )}
      </g>
    </g>
  );
};
