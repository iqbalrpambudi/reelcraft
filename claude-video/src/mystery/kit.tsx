// The dark-mystery kit: a place built per scene (backdrop, ground, one light, a hero surface) and the props the AI
// draws for it. Colors are palette tokens only (svg.ts), so every built place stays in the theme.
import { interpolate, random } from "remotion";
import type { ElementProps } from "../elements/schemas";
import type { StylePreset } from "../styles/presets";
import { B, Cone, type Ctx, Fill, flicker, Glow, H, INK, mix, type Place, Sky, Svg, W } from "./places";
import { paintSvg } from "./svg";

type Set = NonNullable<ElementProps<"mystery-set">["set"]>;
type Prop = ElementProps<"mystery-set">["props"][number];

/** A color token or `a:b:t` mix (svg.ts COLOR_EXPR) as #rrggbb. */
export const tone = (expr: string, s: StylePreset, light: string): string => {
  const base = (k: string) =>
    k === "night" ? INK : k === "cream" ? "#e8e0c8" : k === "white" ? "#ffffff" : k === "light" ? light : s.colors[k as keyof StylePreset["colors"]];
  const [a, b, t] = expr.split(":");
  return b ? mix(base(a), base(b), Number(t)) : base(a);
};

const FLOOR = 0.95; // depth of a built set's floor; the default prop depth, drawn after it
const px = (x: number) => (x / 100) * W;
const py = (y: number) => (y / 100) * H;

export const buildPlace = (b: Set, { s, f, seed }: Ctx): Place => {
  const light = tone(b.light.color, s, s.colors.highlight);
  const c = (e: string) => tone(e, s, light);
  const k = b.light.flicker ? flicker(seed, f) : 1;
  const L = { x: px(b.light.x), y: py(b.light.y) };
  const ground = py(b.horizon);
  const spread = (b.light.spread / 100) * W;
  const base = c(b.tone);
  const hero = b.hero && { x: px(b.hero.x), y: py(b.hero.y), w: px(b.hero.w), h: py(b.hero.h), surface: b.hero.surface, rotate: b.hero.rotate };

  const backdrop =
    b.backdrop === "sky" ? (
      <>
        <Sky id={`${seed}-sky`} top={mix(base, INK, 0.5)} bottom={mix(base, s.colors.paper, 0.7)} stars={b.stars} seed={seed} />
        {b.moon && (
          <Svg>
            <Glow id={`${seed}-moonglow`} x={px(b.moon[0])} y={py(b.moon[1])} r={340} color="#e8ecff" opacity={0.25} />
            <circle cx={px(b.moon[0])} cy={py(b.moon[1])} r={95} fill="#f3efe0" opacity={0.92} />
          </Svg>
        )}
      </>
    ) : (
      <Svg>
        <Fill fill={b.backdrop === "interior" ? mix(base, s.colors.paper, 0.3) : mix(base, INK, 0.6)} />
        {b.backdrop === "interior" &&
          Array.from({ length: 16 }, (_, i) => <rect key={i} x={-B + i * 100} y={-B} width={4} height={H + 2 * B} fill="#ffffff" opacity={0.025} />)}
      </Svg>
    );

  // The floor gets its own layer just behind the people, so objects standing on it (props at 0.95) are drawn over it
  const floor = (
    <Svg>
      <Fill fill={c(b.ground)} y={ground} />
      <rect x={-B} y={ground} width={W + 2 * B} height={12} fill={mix(c(b.ground), s.colors.paper, 0.35)} />
    </Svg>
  );
  const stage = (
    <Svg>
      {b.light.kind === "cone" && (
        <>
          <Cone id={`${seed}-cone`} pts={[L.x - 30, L.x + 30, L.y, L.x - spread, L.x + spread, ground]} color={light} opacity={0.3 * k} />
          <Glow id={`${seed}-pool`} x={L.x} y={ground + 60} r={spread * 1.1} color={light} opacity={0.2 * k} />
        </>
      )}
      {b.light.kind === "bulb" && (
        <>
          <rect x={L.x - 3} y={-B} width={6} height={L.y + B - 20} fill={INK} />
          <path d={`M${L.x - 46},${L.y} L${L.x + 46},${L.y} L${L.x + 28},${L.y - 50} L${L.x - 28},${L.y - 50} Z`} fill={INK} />
          <Glow id={`${seed}-wash`} x={L.x} y={L.y + spread * 0.6} r={spread * 1.4} color={light} opacity={0.16 * k} />
        </>
      )}
      {b.light.kind !== "none" && <Glow id={`${seed}-light`} x={L.x} y={L.y} r={b.light.kind === "glow" ? spread : 170} color={light} opacity={(b.light.kind === "glow" ? 0.3 : 0.75) * k} />}
      {hero?.surface === "paper" && (
        <rect x={hero.x} y={hero.y} width={hero.w} height={hero.h} fill={mix("#e8e0c8", s.colors.bg, 0.3)} transform={`rotate(${hero.rotate} ${hero.x + hero.w / 2} ${hero.y + hero.h / 2})`} />
      )}
      {hero?.surface === "screen" && (
        <g transform={`rotate(${hero.rotate} ${hero.x + hero.w / 2} ${hero.y + hero.h / 2})`}>
          <Glow id={`${seed}-screen`} x={hero.x + hero.w / 2} y={hero.y + hero.h / 2} r={Math.max(hero.w, hero.h) * 1.2} color={mix(s.colors.accent2, "#ffffff", 0.35)} opacity={0.24} />
          <rect x={hero.x - 20} y={hero.y - 20} width={hero.w + 40} height={hero.h + 40} rx={16} fill={INK} />
          <rect x={hero.x} y={hero.y} width={hero.w} height={hero.h} fill={mix(s.colors.bg, s.colors.accent2, 0.16)} />
        </g>
      )}
    </Svg>
  );

  return {
    weather: b.weather,
    ground,
    light: { ...L, color: light },
    // without a hero (no `show`), the camera's default focus is the light
    hero: hero ?? { x: L.x - 160, y: L.y, w: 320, h: 200, surface: "paper" },
    layers: [
      { depth: b.backdrop === "sky" ? 0.15 : 0.5, node: backdrop },
      { depth: FLOOR, node: floor },
      { depth: 1, stage: true, node: stage },
    ],
  };
};

/** A prop's motion at frame f, in its own viewBox units: a transform, an opacity factor, and how far along a slide is. */
const motion = (prop: Prop, id: string, f: number, progress: number) => {
  const [vx, vy, vw, vh] = prop.viewBox.split(" ").map(Number);
  const [cx, cy] = [vx + vw / 2, vy + vh / 2];
  const a = f * prop.speed;
  switch (prop.motion) {
    case "swing":
      return { transform: `rotate(${Math.sin(a / 18) * 7} ${cx} ${vy})`, opacity: 1 };
    case "sway":
      return { transform: `rotate(${Math.sin(a / 25) * 3} ${cx} ${vy + vh})`, opacity: 1 };
    case "bob":
      return { transform: `translate(0 ${Math.sin(a / 20) * vh * 0.04})`, opacity: 1 };
    case "pulse": {
      const k = Math.sin(a / 14);
      return { transform: `translate(${cx} ${cy}) scale(${1 + 0.06 * k}) translate(${-cx} ${-cy})`, opacity: 0.65 + 0.35 * k };
    }
    case "blink":
      return { transform: "", opacity: random(`${id}-blink${Math.floor(a / 4)}`) < 0.25 ? 0.12 : 1 };
    case "spin":
      return { transform: `rotate(${a * 6} ${cx} ${cy})`, opacity: 1 };
    case "slide":
      return { transform: "", opacity: 1, x: prop.x + ((prop.toX ?? prop.x) - prop.x) * progress };
    default:
      return { transform: "", opacity: 1 };
  }
};

/** One parallax layer per prop, at its depth; it fades in at `at` (frames after the set entered) when it has an enterAt.
 *  `frames` is how long the set is on screen (a slide crosses in that time). */
export const propLayers = (props: Prop[], at: number[], t: number, frames: number, { s, f, seed }: Ctx, light: string): Place["layers"] =>
  props.map((prop, i) => {
    const id = `${seed}-p${i}`;
    const { painted, glows } = paintSvg(prop.svg, (e) => tone(e, s, light), (hex) => `${id}-g${hex.slice(1)}`);
    const [, , vw, vh] = prop.viewBox.split(" ").map(Number);
    const shown = prop.enterAt === undefined ? 1 : interpolate(t - at[i], [0, 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const from = prop.enterAt === undefined ? 0 : at[i]; // a slide starts when the prop appears
    const move = motion(prop, id, f, Math.min(1, Math.max(0, (t - from) / Math.max(1, frames - from))));
    const opacity = shown * (prop.flicker ? flicker(id, f) : 1) * move.opacity;
    return {
      depth: prop.depth,
      node: (
        <Svg>
          <defs>
            {glows.map((hex) => (
              <radialGradient key={hex} id={`${id}-g${hex.slice(1)}`}>
                <stop offset="0" stopColor={hex} stopOpacity={1} />
                <stop offset="1" stopColor={hex} stopOpacity={0} />
              </radialGradient>
            ))}
          </defs>
          {opacity > 0 && (
            <svg x={px(move.x ?? prop.x)} y={py(prop.y)} width={px(prop.w)} height={(px(prop.w) * vh) / vw} viewBox={prop.viewBox} overflow="visible">
              {/* checked by svgProblems (schema): shapes and token colors only */}
              <g transform={move.transform || undefined}>
                <g opacity={opacity} dangerouslySetInnerHTML={{ __html: painted }} />
              </g>
            </svg>
          )}
        </Svg>
      ),
    };
  });
