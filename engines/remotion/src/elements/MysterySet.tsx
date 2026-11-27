import React from "react";
import { Easing, interpolate, random } from "remotion";
import { useScene, useSteppedSceneFrame, useStyle } from "../lib/context";
import { HEIGHT, WIDTH } from "../lib/resolve";
import { Ambient } from "../mystery/ambient";
import type { CameraMove } from "../mystery/names";
import { INK, mix, PLACES, type Place } from "../mystery/places";
import { Figure } from "../mystery/Figure";
import { fireTimes, glitchOn, Shadows, Shafts, SkyFlash, Static, strike, Wet } from "../mystery/fx";
import { buildPlace, propLayers, tone } from "../mystery/kit";
import { PaperIcon } from "../paper/Paper";
import { fitFont } from "../paper/text";
import type { TimeRef } from "../schema/storyboard";
import { fontFamily } from "../styles/fonts";
import { resolveColor } from "../styles/presets";
import { useItemTimes } from "./IconElements";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

type P = ElementProps<"mystery-set">;
const MID: [number, number] = [WIDTH / 2, HEIGHT / 2];
const REACH = 190; // how far the camera centre may leave the middle: the sets are drawn with a 240 px bleed

/** Camera zoom and centre at progress `e` (0→1, eased) of the scene; `f` (frame) drives the handheld shake. */
export const camera = (move: CameraMove, focus: [number, number], e: number, f: number) => {
  const toward = (k: number): [number, number] => [MID[0] + (focus[0] - MID[0]) * k, MID[1] + (focus[1] - MID[1]) * k];
  const at = (z: number, c: [number, number]) => ({
    z,
    c: [Math.min(MID[0] + REACH, Math.max(MID[0] - REACH, c[0])), Math.min(MID[1] + REACH, Math.max(MID[1] - REACH, c[1]))] as [number, number],
  });
  switch (move) {
    case "push-in":
      return at(1.04 + 0.32 * e, toward(0.9 * e));
    case "pull-out":
      return at(1.36 - 0.32 * e, toward(0.9 * (1 - e)));
    case "pan-left":
    case "pan-right": {
      const dir = move === "pan-left" ? -1 : 1;
      return at(1.2, [MID[0] - dir * 150 + dir * 300 * e, toward(0.4)[1]]);
    }
    case "tilt-up":
    case "tilt-down": {
      const dir = move === "tilt-up" ? -1 : 1; // the view climbs (a tower, a stairwell) or sinks (to the floor, a well)
      return at(1.2, [toward(0.3)[0], MID[1] - dir * 170 + dir * 340 * e]);
    }
    case "handheld": {
      const [x, y] = toward(0.35);
      return at(1.1 + Math.sin(f / 47) * 0.012, [x + Math.sin(f / 11) * 9 + Math.sin(f / 4.3) * 3, y + Math.cos(f / 13) * 8 + Math.sin(f / 5.1) * 3]);
    }
    case "crash-zoom": {
      const k = Easing.out(Easing.exp)(Math.min(1, e * 5)); // a sudden zoom at the start, then it holds
      return at(1.04 + 0.42 * k, toward(0.95 * k));
    }
    case "drift":
      return at(1.06 + 0.06 * e, toward(0.3 * e));
    default:
      return at(1.04, MID);
  }
};

/** A layer at `depth` moves `depth` times as much as the stage (1): far layers less, the foreground more. */
export const layerTransform = (cam: { z: number; c: [number, number] }, depth: number) => {
  const z = 1 + (cam.z - 1) * depth;
  const cx = MID[0] + (cam.c[0] - MID[0]) * depth;
  const cy = MID[1] + (cam.c[1] - MID[1]) * depth;
  return `translate(${MID[0]}px, ${MID[1]}px) scale(${z}) translate(${-cx}px, ${-cy}px)`;
};

const pct = (x: number, y: number): [number, number] => [(x / 100) * WIDTH, (y / 100) * HEIGHT];

/** What the hero surface shows: glowing type on a screen, or ink on paper; typed in, or rune-like glyphs. */
const HeroShow: React.FC<{ show: NonNullable<P["show"]>; place: Place; t: number; f: number; seed: string }> = ({ show, place, t, f, seed }) => {
  const s = useStyle();
  if (t < 0) return null;
  const screen = place.hero.surface === "screen";
  // text alone may go on its own part of the surface (the right page of a book, not across the spine)
  const { x, y, w, h } = show.text && !show.icon && !show.glyphs && place.hero.text ? place.hero.text : place.hero;
  const rotate = place.hero.rotate ?? 0;
  const color = screen ? mix(s.colors.accent2, "#ffffff", 0.55) : (place.hero.ink ?? "#2a2320");
  const font = fontFamily(screen ? "SpaceGrotesk" : "SpecialElite");
  const text = show.text ?? "";
  const typed = show.type ? text.slice(0, Math.floor(t * 1.2)) : text;
  const pad = Math.max(14, w * 0.07);
  const iconSize = Math.min(w, h) * (text ? 0.42 : 0.62);
  const size = fitFont(text, Math.min(64, h / (show.icon ? 4.2 : 3.2)), w - 2 * pad, screen ? 0.58 : 0.62);
  const on = interpolate(t, [0, 6], [0, 1], { extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: w,
        height: h,
        transform: `rotate(${rotate}deg)`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: pad,
        boxSizing: "border-box",
        overflow: "hidden",
        opacity: on,
        textShadow: screen ? `0 0 14px ${color}` : undefined,
      }}
    >
      {show.icon && (
        <div style={{ filter: screen ? `drop-shadow(0 0 12px ${color})` : "grayscale(0.4) brightness(0.8)" }}>
          <PaperIcon name={show.icon} size={iconSize} color={screen ? color : undefined} depth={0.4} />
        </div>
      )}
      {show.glyphs && <Glyphs w={w - 2 * pad} rows={text ? 2 : 4} color={color} seed={seed} />}
      {text && (
        <div style={{ fontFamily: font, fontSize: size, lineHeight: 1.15, color, textAlign: "center", fontWeight: screen ? 700 : 400, whiteSpace: "pre-wrap" }}>
          {typed}
          {screen && Math.floor(f / 15) % 2 === 0 && <span style={{ display: "inline-block", width: size * 0.5, height: size * 0.9, background: color, marginLeft: 4, verticalAlign: "-0.1em" }} />}
        </div>
      )}
      {screen && (
        <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0 3px, transparent 3px 7px)", pointerEvents: "none" }} />
      )}
    </div>
  );
};

/** Rows of rune-like marks: writing nobody can read yet (no font needed, so nothing renders as boxes). */
const Glyphs: React.FC<{ w: number; rows: number; color: string; seed: string }> = ({ w, rows, color, seed }) => {
  const per = Math.max(4, Math.floor(w / 34));
  return (
    <svg width={w} height={rows * 46} viewBox={`0 0 ${per * 34} ${rows * 46}`}>
      {Array.from({ length: rows * per }, (_, i) => {
        const gx = (i % per) * 34 + 6;
        const gy = Math.floor(i / per) * 46 + 6;
        const r = (n: string) => random(`${seed}-g${i}-${n}`);
        const top = gx + r("a") * 22;
        const d = `M${gx + 11},${gy} L${gx + 11},${gy + 34} M${gx + 11},${gy + r("b") * 14} L${top},${gy + 8 + r("c") * 14}${r("d") > 0.5 ? ` M${gx + 11},${gy + 20} L${gx + 22 * r("e")},${gy + 30}` : ""}`;
        return <path key={i} d={d} stroke={color} strokeWidth={3.4} strokeLinecap="round" fill="none" opacity={0.85} />;
      })}
    </svg>
  );
};

/** A hand-drawn red mark that draws itself: a circle around something, an arrow at it, or a cross over it. */
const Mark: React.FC<{ mark: P["marks"][number]; t: number; seed: string; color: string }> = ({ mark, t, seed, color }) => {
  if (t < 0) return null;
  const [x, y] = pct(mark.x, mark.y);
  const r = (mark.r / 100) * WIDTH;
  const draw = interpolate(t, [0, 12], [0, 1], { extrapolateRight: "clamp" });
  let d: string;
  if (mark.kind === "circle") {
    const pts = Array.from({ length: 26 }, (_, i) => {
      const a = -1.9 + (i / 25) * Math.PI * 2.15; // a little past the start, like a pen stroke
      const k = 1 + (random(`${seed}-m${i}`) - 0.5) * 0.08 + i * 0.004;
      return `${(x + Math.cos(a) * r * 1.15 * k).toFixed(1)},${(y + Math.sin(a) * r * k).toFixed(1)}`;
    });
    d = `M${pts.join(" L")}`;
  } else if (mark.kind === "arrow") {
    const [sx, sy] = [x - r * 2.4, y - r * 2.6];
    const [ex, ey] = [x - r * 0.55, y - r * 0.6];
    d = `M${sx},${sy} Q${x - r * 2.2},${y - r * 0.9} ${ex},${ey} M${ex - r * 0.55},${ey - r * 0.05} L${ex},${ey} L${ex - r * 0.1},${ey - r * 0.55}`;
  } else {
    d = `M${x - r},${y - r} L${x + r},${y + r} M${x + r},${y - r} L${x - r},${y + r}`;
  }
  return <path d={d} stroke={color} strokeWidth={10} fill="none" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} opacity={0.92} />;
};

export const MysterySet: React.FC<ElementComponentProps<P>> = ({ p, el, seed }) => {
  const s = useStyle();
  const { scene } = useScene();
  const f = useSteppedSceneFrame();
  const ctx = { s, f, seed: `${seed}-${p.place ?? "set"}` };
  const base = p.place ? PLACES[p.place](ctx) : buildPlace(p.set!, ctx); // the schema asks for one of them
  const propAt = useItemTimes(p.props.length, 0, p.props.map((x) => x.enterAt) as TimeRef[], el.enterFrame);
  const frames = scene.durationInFrames - el.enterFrame;
  const fxAt = useItemTimes(p.fx.length, 0, p.fx.map((x) => x.at) as TimeRef[], el.enterFrame);
  const fx = (kind: P["fx"][number]["kind"]) => {
    const i = p.fx.findIndex((x) => x.kind === kind);
    return i < 0 ? null : fireTimes(`${seed}-${kind}`, p.fx[i].at === undefined ? undefined : fxAt[i], frames, kind === "lightning" ? [55, 110] : [70, 140]);
  };
  const tt = f - el.enterFrame;
  const flash = strike(fx("lightning") ?? [], tt);
  const glitch = glitchOn(fx("glitch") ?? [], tt);
  const extra: Place["layers"] = [];
  if (flash > 0) extra.push({ depth: base.layers[0].depth + 0.01, node: <SkyFlash k={flash} /> });
  if (fx("shafts")) extra.push({ depth: 1.02, node: <Shafts light={base.light} ground={base.ground} f={f} seed={seed} /> });
  if (fx("wet")) extra.push({ depth: 1.01, node: <Wet light={base.light} ground={base.ground} f={f} seed={seed} /> });
  if (fx("static") && base.hero.surface === "screen") extra.push({ depth: 1.005, node: <Static hero={base.hero} f={f} seed={seed} /> });
  const layers = [...base.layers, ...extra, ...propLayers(p.props, propAt, tt, frames, ctx, base.light.color)].sort((a, b) => a.depth - b.depth);
  const place = { ...base, layers };
  const weather = p.weather ?? place.weather;
  const hero: [number, number] = [place.hero.x + place.hero.w / 2, place.hero.y + place.hero.h / 2];
  const focus = p.focus ? pct(p.focus[0], p.focus[1]) : hero;
  const e = interpolate(f, [0, scene.durationInFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.sin) });
  const cam = camera(p.camera, focus, e, f);
  const [showAt] = useItemTimes(1, 0, p.show?.enterAt ? [p.show.enterAt] : undefined, el.enterFrame);
  const figureAt = useItemTimes(p.figures.length, 0, p.figures.map((x) => x.enterAt) as TimeRef[], el.enterFrame);
  const markAt = useItemTimes(p.marks.length, 0.5, p.marks.map((x) => x.enterAt) as TimeRef[], el.enterFrame);
  const pinAt = useItemTimes(p.pins.length, 0.6, p.pins.map((x) => x.enterAt) as TimeRef[], el.enterFrame);
  const t = f - el.enterFrame;
  const pins = p.pins.map((pin) => pct(pin.x, pin.y));
  const label = fontFamily("Caveat");

  const stage = (
    <>
      {/* on the floor under the people, over the ground the stage layer drew */}
      {fx("shadows") && <Shadows xs={p.figures.map((x) => ({ x: (x.x / 100) * WIDTH, size: x.size }))} light={base.light} ground={base.ground} />}
      {p.show && <HeroShow show={p.show} place={place} t={t - showAt} f={f} seed={seed} />}
      <svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {p.figures.map((fig, i) => {
          const x = (fig.x / 100) * WIDTH;
          return (
            <Figure
              key={i}
              id={`${seed}-fig${i}`}
              kind={fig.kind}
              pose={fig.pose}
              look={fig.look}
              colors={{ skin: resolveColor(s, fig.skin, "paper"), hair: resolveColor(s, fig.hair, "ink"), top: resolveColor(s, fig.top, "paper2"), bottom: resolveColor(s, fig.bottom, "bg") }}
              hair={fig.hairStyle}
              expression={fig.expression}
              night={s.colors.bg}
              x={x}
              y={place.ground}
              h={(fig.pose === "back" ? 900 : 570) * fig.size}
              toX={fig.toX === undefined ? undefined : (fig.toX / 100) * WIDTH}
              flip={fig.flip}
              eyes={fig.eyes}
              rim={place.light.color}
              side={place.light.x >= x ? 1 : -1}
              t={t - figureAt[i]}
              frames={scene.durationInFrames - el.enterFrame - figureAt[i]}
            />
          );
        })}
        {pins.slice(1).map(([x1, y1], i) => {
          const [x0, y0] = pins[i];
          const d = interpolate(t - pinAt[i + 1], [0, 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          if (d <= 0) return null;
          const len = Math.hypot(x1 - x0, y1 - y0);
          return <path key={`s${i}`} d={`M${x0},${y0} Q${(x0 + x1) / 2},${(y0 + y1) / 2 + len * 0.08} ${x1},${y1}`} stroke={s.colors.accent} strokeWidth={5} fill="none" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - d} />;
        })}
        {p.pins.map((pin, i) => {
          if (t < pinAt[i]) return null;
          const [x, y] = pins[i];
          const k = interpolate(t - pinAt[i], [0, 5], [1.6, 1], { extrapolateRight: "clamp" });
          const w = pin.label ? pin.label.length * 19 + 36 : 0;
          return (
            <g key={`p${i}`} transform={`translate(${x} ${y}) scale(${k})`}>
              {pin.label && (
                <g transform={`rotate(${(random(`${seed}-pl${i}`) - 0.5) * 8})`}>
                  <rect x={-w / 2} y={26} width={w} height={54} fill={mix("#efe6cc", s.colors.bg, 0.15)} />
                  <text x={0} y={64} textAnchor="middle" fontFamily={label} fontSize={38} fontWeight={700} fill="#2a2320">
                    {pin.label}
                  </text>
                </g>
              )}
              <circle r={15} fill={s.colors.accent} />
              <circle cx={-4} cy={-4} r={4.5} fill="#ffffff" opacity={0.55} />
            </g>
          );
        })}
        {p.marks.map((m, i) => (
          <Mark key={`m${i}`} mark={m} t={t - markAt[i]} seed={`${seed}-${i}`} color={s.colors.accent} />
        ))}
      </svg>
    </>
  );

  const fill = { position: "absolute" as const, inset: 0, transformOrigin: "0 0" };
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        background: mix(s.colors.bg, INK, 0.3),
        // VHS glitch: the picture jumps sideways with its red and teal channels split
        transform: glitch ? `translateX(${(random(`${seed}-gl${f}`) - 0.5) * 40}px)` : undefined,
        filter: glitch ? `drop-shadow(8px 0 ${s.colors.accent}) drop-shadow(-8px 0 ${s.colors.accent2})` : undefined,
      }}
    >
      {place.layers.map((layer, i) => (
        <React.Fragment key={i}>
          <div style={{ ...fill, transform: layerTransform(cam, layer.depth), filter: p.depthBlur && layer.depth < 0.7 ? "blur(5px)" : undefined }}>
            {layer.node}
            {layer.stage && stage}
          </div>
          {layer.stage && (
            <div style={{ ...fill, transform: layerTransform(cam, 1.1) }}>
              <Ambient weather={weather} front={false} f={f} seed={seed} light={place.light} />
            </div>
          )}
        </React.Fragment>
      ))}
      <div style={{ ...fill, transform: layerTransform(cam, 1.25) }}>
        <Ambient weather={weather} front f={f} seed={seed} light={place.light} />
      </div>
      {flash > 0 && <div style={{ position: "absolute", inset: 0, background: "#eef2ff", opacity: 0.18 * flash }} />}
      {glitch &&
        [0, 1, 2].map((i) => (
          <div key={i} style={{ position: "absolute", left: 0, right: 0, top: `${random(`${seed}-gb${f}-${i}`) * 90}%`, height: 10 + random(`${seed}-gh${f}-${i}`) * 40, background: i === 1 ? s.colors.accent2 : s.colors.bg, opacity: 0.35 }} />
        ))}
      {p.grade && <div style={{ position: "absolute", inset: 0, background: tone(p.grade.color, s, place.light.color), mixBlendMode: "soft-light", opacity: p.grade.strength * 2 }} />}
    </div>
  );
};
