import React from "react";
import { Img, interpolate, staticFile } from "remotion";
import { usePop, useStyle } from "../lib/context";
import { projector, type GeoCountry, type GeoMap } from "../lib/geo";
import { FPS } from "../lib/resolve";
import { useStaticJson } from "../lib/useStaticJson";
import { useType } from "../paper/text";
import { resolveColor } from "../styles/presets";
import { useItemTimes } from "./IconElements";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

type P = ElementProps<"world-map">;
/** Camera: world px (basemap px) that sits on the anchor point, and screen px per world px. */
type Cam = { x: number; y: number; s: number };

/** Camera targets land between the headline (top) and the captions (y ≈ 1370). */
const ANCHOR_Y = 0.43;
const SAFE = { w: 960, h: 900 };
const EXIT_FRAMES = 8;

const camFor = (map: GeoMap, v: P["from"], box: { w: number }): Cam => {
  if ("fit" in v) {
    const boxes = v.fit.map((id) => map.countries[id].box);
    const [x0, y0, x1, y1] = [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...boxes.map((b) => b[i])));
    const s = Math.min(SAFE.w / ((x1 - x0) * (1 + 2 * v.pad)), SAFE.h / ((y1 - y0) * (1 + 2 * v.pad)));
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s };
  }
  const [x, y] = projector(map.bbox, map.res)(...v.center);
  return { x, y, s: box.w / (v.span * map.res) };
};

const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);

/** Fly from a to b: pan + log-zoom, pulling out mid-flight in proportion to the distance travelled. */
const fly = (a: Cam, b: Cam, u: number): Cam => {
  const e = easeInOut(Math.min(1, Math.max(0, u)));
  const travel = Math.hypot(b.x - a.x, b.y - a.y) * Math.min(a.s, b.s);
  const pull = 1 + Math.min(0.6, travel / 2500) * Math.sin(Math.PI * e);
  return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, s: Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * e) / pull };
};

const pathCache = new WeakMap<GeoCountry, string>();
/** SVG path of the country relative to its box (also used as CSS clip-path). */
const countryPath = (c: GeoCountry) => {
  let d = pathCache.get(c);
  if (!d) {
    d = c.rings.map((r) => "M" + r.map(([x, y]) => `${x - c.box[0]} ${y - c.box[1]}`).join("L") + "Z").join("");
    pathCache.set(c, d);
  }
  return d;
};

export const WorldMap: React.FC<ElementComponentProps<P>> = ({ p, t, box, el }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const map = useStaticJson<GeoMap>(p.map, "run `pnpm geo <slug> --bbox …`");
  const [moveT] = useItemTimes(1, 0, [p.moveAt], el.enterFrame);
  const enterTimes = useItemTimes(p.countries.length, 0, p.countries.map((c) => c.enterAt ?? "start"), el.enterFrame);
  const exitTimes = useItemTimes(p.countries.length, 0, p.countries.map((c) => c.exitAt ?? "end"), el.enterFrame);
  const pinTimes = useItemTimes(p.pins.length, 0, p.pins.map((q) => q.enterAt ?? "start"), el.enterFrame);
  if (!map) return null;

  const views = [p.from, ...(p.to ? [p.to] : [])];
  const missing = [...views.flatMap((v) => ("fit" in v ? v.fit : [])), ...p.countries.map((c) => c.id), ...p.pins.flatMap((q) => (q.flag ? [q.flag] : []))].filter(
    (id) => !map.countries[id],
  );
  if (missing.length > 0) {
    return (
      <div style={{ background: "#ff2d55", color: "white", font: "28px monospace", padding: 20 }}>
        world-map: {missing.join(", ")} not in {p.map}. Add them with `pnpm geo &lt;slug&gt; --countries …`.
      </div>
    );
  }

  const from = camFor(map, p.from, box);
  const cam = p.to ? fly(from, camFor(map, p.to, box), (t - moveT) / (p.seconds * FPS)) : from;
  const ax = box.w / 2;
  const ay = box.h * ANCHOR_Y;
  const project = projector(map.bbox, map.res);
  const toScreen = (lon: number, lat: number) => {
    const [x, y] = project(lon, lat);
    return [ax + (x - cam.x) * cam.s, ay + (y - cam.y) * cam.s];
  };

  return (
    <div style={{ position: "relative", width: box.w, height: box.h, overflow: "hidden", background: s.colors.bg }}>
      <div
        style={{
          position: "absolute",
          width: map.width,
          height: map.height,
          transformOrigin: "0 0",
          transform: `translate(${ax - cam.x * cam.s}px, ${ay - cam.y * cam.s}px) scale(${cam.s})`,
        }}
      >
        {map.under && (
          <Img
            src={staticFile(map.under.image)}
            style={{ position: "absolute", left: map.under.x, top: map.under.y, transformOrigin: "0 0", transform: `scale(${map.under.scale})` }}
          />
        )}
        <Img src={staticFile(map.image)} style={{ position: "absolute", display: "block", width: map.width, height: map.height }} />
        {p.countries.map((c, i) => {
          const country = map.countries[c.id];
          const k = c.enterAt === undefined ? 1 : pop(t - enterTimes[i], { damping: 12 });
          const out = c.exitAt === undefined ? 0 : interpolate(t - exitTimes[i], [0, EXIT_FRAMES], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          if (k <= 0 || out >= 1) return null;
          const [x0, y0, x1, y1] = country.box;
          const d = countryPath(country);
          const fill = { display: "block", width: "100%", height: "100%", clipPath: `path('${d}')` } as const;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: x0,
                top: y0,
                width: x1 - x0,
                height: y1 - y0,
                opacity: Math.min(1, k * 2) * (1 - out),
                transform: `scale(${0.75 + 0.25 * k})`,
                filter: `drop-shadow(0 ${5 / cam.s}px ${5 / cam.s}px rgba(0,0,0,0.5))`,
              }}
            >
              {c.fill === "flag" ? (
                <Img src={staticFile(`assets/flags/4x3/${country.iso2}.svg`)} style={{ ...fill, objectFit: "fill" }} />
              ) : (
                <div style={{ ...fill, background: resolveColor(s, c.fill, "accent") }} />
              )}
              <svg width={x1 - x0} height={y1 - y0} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
                <path d={d} fill="none" stroke="#ffffff" strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
          );
        })}
      </div>
      {p.pins.map((q, i) => {
        const k = q.enterAt === undefined ? 1 : pop(t - pinTimes[i], { damping: 11 });
        if (k <= 0) return null;
        const [x, y] = toScreen(q.lon, q.lat);
        const lift = 70 * k;
        const badge = 132;
        return (
          <div key={i} style={{ position: "absolute", left: x, top: y, opacity: Math.min(1, k * 2) }}>
            <div style={{ position: "absolute", left: -2, top: -lift, width: 4, height: lift, background: "#ffffff" }} />
            <div style={{ position: "absolute", left: -10, top: -10, width: 20, height: 20, borderRadius: 10, background: s.colors.highlight, border: "4px solid #ffffff", boxSizing: "border-box" }} />
            <div style={{ position: "absolute", left: 0, top: -lift, transform: `translate(-50%, -100%) scale(${0.6 + 0.4 * k})`, transformOrigin: "50% 100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              {q.flag && (
                <Img
                  src={staticFile(`assets/flags/1x1/${map.countries[q.flag].iso2}.svg`)}
                  style={{ width: badge, height: badge, borderRadius: badge / 2, objectFit: "cover", border: "6px solid #ffffff", boxSizing: "border-box", boxShadow: "0 8px 18px rgba(0,0,0,0.45)" }}
                />
              )}
              {q.text && (
                <div style={{ whiteSpace: "nowrap", background: s.colors.ink, color: "#ffffff", fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: 36, padding: "10px 22px", borderRadius: 14, border: "3px solid rgba(255,255,255,0.85)", boxShadow: "0 6px 14px rgba(0,0,0,0.35)" }}>
                  {q.text}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
