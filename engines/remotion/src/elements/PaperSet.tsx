// paper-cut: a layered cut-paper diorama built per scene. Each layer is a sheet with a rough edge, paper grain and a
// shadow that grows toward the front; the camera moves the layers at their depth (parallax), like a real paper set.
import { noise2D } from "@remotion/noise";
import React from "react";
import { interpolate, random } from "remotion";
import { useScene, useSteppedSceneFrame, useStyle } from "../lib/context";
import { HEIGHT, WIDTH } from "../lib/resolve";
import { propLayers, tone } from "../mystery/kit";
import { B, H, mix, Svg, W } from "../mystery/places";
import { PaperIcon } from "../paper/Paper";

import type { TimeRef } from "../schema/storyboard";
import type { StylePreset } from "../styles/presets";
import { useItemTimes } from "./IconElements";
import { camera, layerTransform } from "./MysterySet";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

type P = ElementProps<"paper-set">;
type Layer = P["layers"][number];
const L = -B;
const R = W + B;
const BOTTOM = H + B;

/** x positions across the bleed, every `step` px, with a seeded value each. */
const across = (step: number, seed: string) =>
  Array.from({ length: Math.ceil((R - L) / step) + 1 }, (_, i) => ({ x: L + i * step, r: random(`${seed}-${i}`) }));

/** A smooth outline through the points, closed down to the bottom. */
const smooth = (pts: [number, number][]) => {
  let d = `M${L},${BOTTOM} L${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    d += ` C${x0 + (x1 - x0) / 2},${y0} ${x0 + (x1 - x0) / 2},${y1} ${x1},${y1}`;
  }
  return `${d} L${R},${BOTTOM} Z`;
};

const Shapes: React.FC<{ layer: Layer; s: StylePreset; f: number; seed: string }> = ({ layer, s, f, seed }) => {
  const c = tone(layer.tone, s, s.colors.highlight);
  const top = (layer.y / 100) * H;
  const id = `${seed}-${layer.kind}${layer.seed}`;
  const light = mix(c, s.colors.paper, 0.55);
  switch (layer.kind) {
    case "hills":
      return <path d={smooth(across(300, id).map(({ x, r }) => [x, top + r * 140]))} fill={c} />;
    case "waves": {
      const shift = (f * 1.2 * layer.depth) % 120; // the sea rolls slowly sideways
      return <path d={smooth(Array.from({ length: Math.ceil((R - L) / 60) + 3 }, (_, i) => [L - 120 + i * 60 + shift, top + (i % 2 ? 18 : -18)]))} fill={c} />;
    }
    case "ground":
      return <path d={smooth(across(180, id).map(({ x, r }) => [x, top + r * 14]))} fill={c} />;
    case "mountains": {
      const peaks = across(260, id);
      const pts = peaks.map(({ x, r }, i) => `${x},${top + (i % 2 ? 160 + r * 120 : r * 90)}`);
      return <polygon points={`${L},${BOTTOM} ${pts.join(" ")} ${R},${BOTTOM}`} fill={c} />;
    }
    case "skyline": {
      let x = L;
      const out: React.ReactNode[] = [];
      for (let i = 0; x < R; i++) {
        const w = 90 + random(`${id}-w${i}`) * 110;
        const y = top + random(`${id}-h${i}`) * 260;
        out.push(<rect key={i} x={x} y={y} width={w + 2} height={BOTTOM - y} fill={c} />);
        for (let wy = y + 34; wy < y + 240; wy += 56)
          for (let wx = x + 18; wx < x + w - 30; wx += 40)
            if (random(`${id}-l${i}-${wx}-${wy}`) < 0.45) out.push(<rect key={`${i}-${wx}-${wy}`} x={wx} y={wy} width={18} height={26} fill={light} />);
        x += w;
      }
      return <>{out}</>;
    }
    case "trees": {
      const trunk = mix(c, s.colors.ink, 0.45);
      return (
        <>
          {across(150, id).map(({ x, r }, i) => {
            const h = 150 + r * 130;
            const cx = x + (random(`${id}-x${i}`) - 0.5) * 60;
            const base = top + 260;
            return (
              <g key={i}>
                <rect x={cx - 9} y={base - h * 0.45} width={18} height={h * 0.45 + 20} fill={trunk} />
                {random(`${id}-k${i}`) < 0.5 ? (
                  <circle cx={cx} cy={base - h * 0.62} r={h * 0.36} fill={c} />
                ) : (
                  <polygon points={`${cx},${base - h} ${cx - h * 0.33},${base - h * 0.3} ${cx + h * 0.33},${base - h * 0.3}`} fill={c} />
                )}
              </g>
            );
          })}
          <path d={smooth(across(240, `${id}-g`).map(({ x, r }) => [x, top + 250 + r * 20]))} fill={mix(c, s.colors.ink, 0.15)} />
        </>
      );
    }
    case "clouds":
      return (
        <>
          {Array.from({ length: 4 }, (_, i) => {
            const x = L + ((random(`${id}-cx${i}`) * (R - L) + f * 0.4 * layer.depth) % (R - L));
            const y = top + (random(`${id}-cy${i}`) - 0.5) * 160;
            const k = 0.7 + random(`${id}-cs${i}`) * 0.6;
            return (
              <g key={i} transform={`translate(${x} ${y}) scale(${k})`}>
                <circle cx={-60} cy={10} r={50} fill={c} />
                <circle cx={0} cy={-20} r={70} fill={c} />
                <circle cx={65} cy={8} r={52} fill={c} />
                <rect x={-110} y={10} width={225} height={50} rx={25} fill={c} />
              </g>
            );
          })}
        </>
      );
  }
};

/** Rough cut edge + grain, and a shadow cast up onto the sheet behind: the light is above and in front of the set,
 *  so each sheet darkens the one behind it just over its own edge. Nearer sheets stand further off and cast more. */
const setShadow = (s: StylePreset, depth: number) => {
  const d = Math.max(8, s.shadowDepth) * (0.5 + depth);
  const rough = s.roughness > 0 ? "url(#pc-paper) " : "";
  return `${rough}drop-shadow(0px ${(-d * 0.25).toFixed(1)}px ${(d * 0.35).toFixed(1)}px ${s.colors.shadow}) drop-shadow(0px ${(-d * 0.6).toFixed(1)}px ${(d * 1.6).toFixed(1)}px ${s.colors.shadow})`;
};

export const PaperSet: React.FC<ElementComponentProps<P>> = ({ p, el, seed }) => {
  const s = useStyle();
  const { scene } = useScene();
  const f = useSteppedSceneFrame();
  const t = f - el.enterFrame;
  const frames = scene.durationInFrames - el.enterFrame;
  const propAt = useItemTimes(p.props.length, 0, p.props.map((x) => x.enterAt) as TimeRef[], el.enterFrame);
  const iconAt = useItemTimes(p.icons.length, 0, p.icons.map((x) => x.enterAt) as TimeRef[], el.enterFrame);
  const sky = tone(p.sky, s, s.colors.highlight);

  // back to front; the sky is a flat sheet, the rest are cut-outs that cast shadows
  const layers: { depth: number; node: React.ReactNode; flat?: boolean }[] = [
    {
      depth: 0.1,
      flat: true,
      node: (
        <Svg>
          <defs>
            <linearGradient id={`${seed}-sky`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={mix(sky, s.colors.paper, 0.1)} />
              <stop offset="1" stopColor={mix(sky, s.colors.paper, 0.55)} />
            </linearGradient>
          </defs>
          <rect x={L} y={-B} width={R - L} height={H + 2 * B} fill={`url(#${seed}-sky)`} />
        </Svg>
      ),
    },
    ...(p.sun
      ? [{ depth: 0.12, node: <Svg><circle cx={(p.sun.x / 100) * W} cy={(p.sun.y / 100) * H} r={p.sun.kind === "moon" ? 80 : 115} fill={tone(p.sun.tone, s, s.colors.highlight)} /></Svg> }]
      : []),
    ...p.layers.map((layer, i) => ({ depth: layer.depth + i * 1e-4, node: <Svg><Shapes layer={layer} s={s} f={f} seed={seed} /></Svg> })),
    ...propLayers(p.props, propAt, t, frames, { s, f, seed }, s.colors.highlight),
    ...p.icons.map((ic, i) => {
      const size = (ic.size / 100) * W;
      const k = interpolate(t - iconAt[i], [0, 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      return {
        depth: ic.depth + 0.001,
        node: k > 0 && (
          <div style={{ position: "absolute", left: (ic.x / 100) * W, top: (ic.y / 100) * H, transform: `scale(${0.6 + 0.4 * k})`, opacity: k }}>
            <PaperIcon name={ic.icon} size={size} color={ic.color} />
          </div>
        ),
      };
    }),
  ].sort((a, b) => a.depth - b.depth);

  const mid: [number, number] = [WIDTH / 2, HEIGHT / 2];
  const focus: [number, number] = p.focus ? [(p.focus[0] / 100) * WIDTH, (p.focus[1] / 100) * HEIGHT] : mid;
  const e = interpolate(f, [0, scene.durationInFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const cam = camera(p.camera, focus, e, f);
  const fill = { position: "absolute" as const, inset: 0, transformOrigin: "0 0" };
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: sky }}>
      {layers.map((layer, i) => {
        // a little sway per sheet, like paper hung on threads; nearer sheets sway more
        const dx = noise2D(`${seed}-l${i}`, f * 0.01, 0) * 4 * layer.depth;
        const dy = noise2D(`${seed}-l${i}`, 0, f * 0.01) * 3 * layer.depth;
        return (
          <div key={i} style={{ ...fill, transform: `${layerTransform(cam, layer.depth)} translate(${dx}px, ${dy}px)` }}>
            {/* the filter box is the layer plus its bleed, so the rough edge and shadow are never clipped */}
            <div style={{ position: "absolute", left: -B, top: -B, width: W + 2 * B, height: H + 2 * B, filter: layer.flat ? undefined : setShadow(s, layer.depth) }}>
              <div style={{ position: "absolute", left: B, top: B, width: W, height: H }}>{layer.node}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
