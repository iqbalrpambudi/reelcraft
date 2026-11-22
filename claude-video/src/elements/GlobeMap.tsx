import maplibregl, { type GeoJSONSourceSpecification, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cancelRender, continueRender, delayRender, interpolate, useCurrentFrame } from "remotion";
import { usePop, useStyle } from "../lib/context";
import { GIBS_TILES, haversine, lineUpTo, mercY, type PlacesFile } from "../lib/geo";
import { FPS } from "../lib/resolve";
import { useStaticJson } from "../lib/useStaticJson";
import { useType } from "../paper/text";
import { resolveColor } from "../styles/presets";
import { useItemTimes } from "./IconElements";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

type P = ElementProps<"globe-map">;
type CountryProps = { id: string; name: string; bounds: [number, number, number, number]; label: [number, number] };
type Countries = { type: "FeatureCollection"; features: { properties: CountryProps }[] };
type Cam = { lon: number; lat: number; zoom: number; pitch: number; bearing: number };

/** Fitted countries land between the headline (top) and the captions (y ≈ 1370). */
const FIT_PADDING = { top: 420, bottom: 640, left: 48, right: 48 };
/** Label font sizes: under the 64 px headline. */
const LABEL_SIZE = { s: 34, m: 44, l: 56, xl: 72 };
/** Vertical field of view: MapLibre's 36.87° puts the camera so close the map bulges like a fisheye; at 8° the
 *  globe looks like a photo of Earth from afar (picked by comparing 36.87 / 15 / 8). */
const FOV = 8;
/** A fit on one city or a short hop would zoom to street level: frame at least this many degrees. */
const MIN_SPAN = 12;
const FADE = 8;
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);

// Tiles go through a retrying fetch: during a parallel render a dropped request would leave a hole in that frame.
maplibregl.addProtocol("gibs", async ({ url }, abort) => {
  const real = url.replace("gibs://", "https://");
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(real, { signal: abort.signal });
      if (r.ok) return { data: await r.arrayBuffer() };
      if (r.status === 404 || attempt >= 4) throw new Error(`HTTP ${r.status}`);
    } catch (e) {
      if (abort.signal.aborted || attempt >= 4) throw new Error(`globe-map tile failed: ${real} (${(e as Error).message})`);
    }
    await new Promise((res) => setTimeout(res, 300 * attempt));
  }
});

const style = (data: Countries): StyleSpecification => ({
  version: 8,
  projection: { type: "globe" },
  transition: { duration: 0, delay: 0 },
  // Atmosphere halo when zoomed out, gone once the camera is close.
  sky: { "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 4, 1, 6, 0] },
  sources: {
    earth: { type: "raster", tiles: [GIBS_TILES.replace("https://", "gibs://")], tileSize: 256, maxzoom: 8 },
    countries: { type: "geojson", data: data as unknown as GeoJSONSourceSpecification["data"], promoteId: "id" },
    routes: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
  },
  layers: [
    // Ocean-colored globe under the imagery, so a tile that is late or a seam between tiles never shows black.
    { id: "ocean", type: "background", paint: { "background-color": "#0b2a52" } },
    { id: "earth", type: "raster", source: "earth", paint: { "raster-fade-duration": 0 } },
    {
      id: "country-fill",
      type: "fill",
      source: "countries",
      paint: { "fill-color": ["coalesce", ["feature-state", "color"], "#000000"], "fill-opacity": ["coalesce", ["feature-state", "fill"], 0] },
    },
    {
      id: "country-line",
      type: "line",
      source: "countries",
      paint: { "line-color": "#ffffff", "line-width": 3, "line-opacity": ["coalesce", ["feature-state", "line"], 0] },
    },
    {
      id: "route-casing",
      type: "line",
      source: "routes",
      filter: ["==", ["geometry-type"], "LineString"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#0b1320", "line-width": 13, "line-opacity": 0.55 },
    },
    {
      id: "route-line",
      type: "line",
      source: "routes",
      filter: ["==", ["geometry-type"], "LineString"],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["get", "color"], "line-width": 8 },
    },
    {
      id: "route-point",
      type: "circle",
      source: "routes",
      filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-color": ["get", "color"], "circle-radius": ["get", "r"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 3 },
    },
  ],
});

/** Bounds grown around their centre to at least MIN_SPAN degrees. */
const atLeast = ([w, s, e, n]: CountryProps["bounds"]): CountryProps["bounds"] => {
  const [cx, cy, hx, hy] = [(w + e) / 2, (s + n) / 2, Math.max(e - w, MIN_SPAN) / 2, Math.max(n - s, MIN_SPAN / 2) / 2];
  return [cx - hx, cy - hy, cx + hx, cy + hy];
};

/** Camera that frames bounds inside FIT_PADDING. Pure Web Mercator math: map.cameraForBounds depends on where the
 *  globe currently points, which differs per render tab and made the camera jump between frames. */
const fitCam = ([w, s, e, n]: CountryProps["bounds"], box: { w: number; h: number }, pitch: number, bearing: number): Cam => {
  const { top: T, bottom: B, left: L, right: R } = FIT_PADDING;
  const [x0, x1] = [(w + 180) / 360, (e + 180) / 360];
  const [y0, y1] = [(1 - mercY(n) / Math.PI) / 2, (1 - mercY(s) / Math.PI) / 2];
  const zoom = Math.log2(Math.min((box.w - L - R) / ((x1 - x0) * 512), (box.h - T - B) / ((y1 - y0) * 512)));
  const scale = 512 * 2 ** zoom;
  const cx = (x0 + x1) / 2 + (R - L) / 2 / scale;
  const cy = (y0 + y1) / 2 + (B - T) / 2 / scale;
  return { lon: cx * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180) / Math.PI, zoom, pitch, bearing };
};

/** jumpTo, but zoom/pitch/bearing first: the globe constrains the new center with the *current* zoom, so the
 *  same camera landed elsewhere depending on the previously rendered frame. */
const jump = (map: maplibregl.Map, cam: maplibregl.JumpToOptions) => {
  map.jumpTo({ zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing });
  map.jumpTo(cam);
};

/** Fly from a to b: pan + zoom, pulling out mid-flight when the hop is longer than the frame can show. */
const fly = (a: Cam, b: Cam, u: number, width: number): Cam => {
  const e = easeInOut(clamp01(u));
  let dLon = b.lon - a.lon;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  const travel = Math.hypot(dLon * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180), b.lat - a.lat);
  const zFit = Math.log2((360 * width) / 512 / Math.max(travel, 1e-3));
  const pull = Math.max(0, Math.min(a.zoom, b.zoom) - zFit) * Math.sin(Math.PI * e);
  const mix = (x: number, y: number) => x + (y - x) * e;
  return { lon: a.lon + dLon * e, lat: mix(a.lat, b.lat), zoom: mix(a.zoom, b.zoom) - pull, pitch: mix(a.pitch, b.pitch), bearing: mix(a.bearing, b.bearing) };
};

export const GlobeMap: React.FC<ElementComponentProps<P>> = ({ p, t, box, el }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const frame = useCurrentFrame();
  const data = useStaticJson<Countries>(p.map, "run `pnpm geo <slug> --countries …`");
  const refs = [...p.labels.map((l) => l.at), ...[p.from, ...(p.to ? [p.to] : [])].flatMap((v) => ("fit" in v ? v.fit : []))];
  const usesPlaces = p.routes.length > 0 || refs.some((r) => r.startsWith("place:") || r.startsWith("route:"));
  const places = useStaticJson<PlacesFile>(usesPlaces ? p.map.replace(/[^/]+$/, "places.json") : null, "run `pnpm geo <slug> --places … --route …`");
  const ref = useRef<HTMLDivElement>(null);
  const camRef = useRef<maplibregl.JumpToOptions | null>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [loading] = useState(() => delayRender("globe-map: first tiles"));
  const [moveT] = useItemTimes(1, 0, [p.moveAt], el.enterFrame);
  const enterTimes = useItemTimes(p.countries.length, 0, p.countries.map((c) => c.enterAt ?? "start"), el.enterFrame);
  const exitTimes = useItemTimes(p.countries.length, 0, p.countries.map((c) => c.exitAt ?? "end"), el.enterFrame);
  const labelIn = useItemTimes(p.labels.length, 0, p.labels.map((l) => l.enterAt ?? "start"), el.enterFrame);
  const labelStrike = useItemTimes(p.labels.length, 0, p.labels.map((l) => l.strikeAt ?? "end"), el.enterFrame);
  const labelOut = useItemTimes(p.labels.length, 0, p.labels.map((l) => l.exitAt ?? "end"), el.enterFrame);
  const routeIn = useItemTimes(p.routes.length, 0, p.routes.map((r) => r.enterAt ?? "start"), el.enterFrame);

  useEffect(() => {
    if (!data || !ref.current) return;
    const m = new maplibregl.Map({
      container: ref.current,
      style: style(data),
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      // Remotion screenshots the page; without this the WebGL canvas can come out blank.
      canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
    });
    m.setVerticalFieldOfView(FOV);
    m.once("load", () => {
      // The globe corrects latitude with a GPU measurement blended over 0.5 s of wall-clock time, so the same frame
      // rendered in another tab or order lands elsewhere. Pin the correction to 0 for deterministic frames.
      // shortcut: patches MapLibre 5.24 internals (version pinned in package.json); re-check on upgrade.
      const globe = (m.style as unknown as { projection?: { _verticalPerspectiveProjection?: Record<string, unknown> } }).projection?._verticalPerspectiveProjection;
      if (!globe) return cancelRender(new Error("globe-map: MapLibre internals changed; update the latitude-correction patch"));
      Object.defineProperty(Object.getPrototypeOf(globe), "latitudeErrorCorrectionRadians", { get: () => 0, configurable: true });
      setMap(m);
      continueRender(loading);
    });
    m.on("error", (e) => console.warn(String(e.error?.message ?? e.error))); // a missing tile must not fail the render
    return () => m.remove();
  }, [data, loading]);

  // Hold each frame until its tiles are drawn. Layout effect, not a plain one: that runs after paint, so Remotion
  // could screenshot first and get this tab's previous frame (holes, frames out of order in fast flights).
  useLayoutEffect(() => {
    if (!map) return;
    const handle = delayRender(`globe-map frame ${frame}`);
    jump(map, camRef.current!);
    map.once("idle", () => continueRender(handle));
    map.triggerRepaint();
  }, [map, frame]);

  let content: React.ReactNode = null;
  if (map && data && (places || !usesPlaces)) {
    const byId = new Map(data.features.map((f) => [f.properties.id, f.properties]));
    const route = (id: string) => places?.routes[id];
    const place = (name: string) => places?.places[name];
    /** Bounds of a country id, `place:<name>` or `route:<id>`; undefined when it doesn't exist. */
    const boundsOf = (ref: string): CountryProps["bounds"] | undefined => {
      if (ref.startsWith("place:")) {
        const q = place(ref.slice(6));
        return q && [q.lon, q.lat, q.lon, q.lat];
      }
      if (ref.startsWith("route:")) {
        const c = route(ref.slice(6))?.coordinates;
        return c && [Math.min(...c.map((x) => x[0])), Math.min(...c.map((x) => x[1])), Math.max(...c.map((x) => x[0])), Math.max(...c.map((x) => x[1]))];
      }
      return byId.get(ref)?.bounds;
    };
    const missing = [
      ...refs.filter((r) => !boundsOf(r)),
      ...p.countries.map((c) => c.id).filter((id) => !byId.has(id)),
      ...p.routes.flatMap((r) => [...(route(r.id) ? [] : [`route ${r.id}`]), ...r.stops.filter((s) => !place(s)).map((s) => `place ${s}`)]),
    ];
    if (missing.length > 0) cancelRender(new Error(`globe-map: ${missing.join(", ")} not found — add countries with \`pnpm geo <slug> --countries …\`, places/routes with \`--places\` / \`--route\``));

    const camOf = (v: P["from"]): Cam => {
      if ("center" in v) return { lon: v.center[0], lat: v.center[1], zoom: v.zoom, pitch: v.pitch, bearing: v.bearing };
      const bs = v.fit.map((id) => boundsOf(id)!);
      const b: CountryProps["bounds"] = [Math.min(...bs.map((x) => x[0])), Math.min(...bs.map((x) => x[1])), Math.max(...bs.map((x) => x[2])), Math.max(...bs.map((x) => x[3]))];
      return fitCam(atLeast(b), box, v.pitch, v.bearing);
    };
    const from = camOf(p.from);
    const cam = p.to ? fly(from, camOf(p.to), (t - moveT) / (p.seconds * FPS), box.w) : from;
    // Moving the map during render keeps map.project() below in sync with this frame; the effect above waits for the tiles.
    camRef.current = { center: [cam.lon, cam.lat], zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing };
    jump(map, camRef.current);
    p.countries.forEach((c, i) => {
      const k = c.enterAt === undefined ? 1 : pop(t - enterTimes[i], { damping: 14 });
      const out = c.exitAt === undefined ? 0 : clamp01((t - exitTimes[i]) / FADE);
      const v = clamp01(k) * (1 - out);
      map.setFeatureState({ source: "countries", id: c.id }, { color: resolveColor(s, c.color, "accent3"), fill: v * c.opacity, line: v });
    });
    if (p.routes.length > 0) {
      const features = p.routes.flatMap((r, i) => {
        const color = resolveColor(s, r.color, "highlight");
        const all = r.reverse ? [...route(r.id)!.coordinates].reverse() : route(r.id)!.coordinates;
        const u = r.enterAt === undefined ? 1 : easeInOut(clamp01((t - routeIn[i]) / (r.seconds * FPS)));
        if (u <= 0) return [];
        const drawn = lineUpTo(all, u);
        const head = drawn[drawn.length - 1];
        // A stop gets its dot once the line has reached the vertex nearest to it.
        const reached = r.stops.map((name) => place(name)!).filter((q) => {
          const near = all.reduce((best, c, j) => (haversine(c, [q.lon, q.lat]) < haversine(all[best], [q.lon, q.lat]) ? j : best), 0);
          return near <= drawn.length - 1;
        });
        return [
          { type: "Feature" as const, properties: { color }, geometry: { type: "LineString" as const, coordinates: drawn } },
          ...reached.map((q) => ({ type: "Feature" as const, properties: { color, r: 7 }, geometry: { type: "Point" as const, coordinates: [q.lon, q.lat] } })),
          ...(u < 1 ? [{ type: "Feature" as const, properties: { color, r: 11 }, geometry: { type: "Point" as const, coordinates: head } }] : []),
        ];
      });
      (map.getSource("routes") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features });
    }

    content = p.labels.map((l, i) => {
      const k = l.enterAt === undefined ? 1 : pop(t - labelIn[i], { damping: 11 });
      const out = l.exitAt === undefined ? 0 : clamp01((t - labelOut[i]) / FADE);
      if (k <= 0 || out >= 1) return null;
      const q = l.at.startsWith("place:") ? place(l.at.slice(6))! : null;
      const [lon, lat] = q ? [q.lon, q.lat] : byId.get(l.at)!.label;
      const { x, y } = map.project([lon, lat]);
      const size = LABEL_SIZE[l.size];
      // A city at the frame's edge keeps its dot there; its name slides inward instead of off-screen.
      const inside = (px: number, text: string, fsz: number) => {
        const half = text.length * fsz * 0.3 + 12;
        return Math.min(Math.max(px, half + 16), box.w - half - 16);
      };
      const strike = l.strikeAt === undefined ? 0 : t - labelStrike[i];
      const bar = (n: number) => interpolate(strike, [n * 4, n * 4 + 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
      return (
        // A place is a point: a dot marks it and the name sits above, so the text never hides where it is.
        <React.Fragment key={i}>
        {q && (
          <div style={{ position: "absolute", left: x - 9, top: y - 9, width: 18, height: 18, borderRadius: 9, background: "#ffffff", border: `4px solid ${s.colors.ink}`, boxSizing: "border-box", transform: `scale(${k})`, opacity: 1 - out }} />
        )}
        <div style={{ position: "absolute", left: q ? inside(x, l.text, size) : x, top: q ? y - 18 : y, transform: `translate(-50%, ${q ? "-100%" : "-50%"}) scale(${0.6 + 0.4 * k})`, transformOrigin: q ? "50% 100%" : "50% 50%", opacity: Math.min(1, k * 2) * (1 - out) }}>
          <div
            style={{
              whiteSpace: "nowrap",
              fontFamily: type.display,
              fontWeight: type.displayWeight,
              fontSize: size,
              color: "#ffffff",
              WebkitTextStroke: `${size / 9}px ${s.colors.ink}`,
              paintOrder: "stroke fill",
              textShadow: "0 6px 14px rgba(0,0,0,0.45)",
            }}
          >
            {l.text}
          </div>
          {[0, 1].map((n) =>
            bar(n) > 0 ? (
              <div
                key={n}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: size * 1.5,
                  height: size * 0.24,
                  borderRadius: size * 0.12,
                  background: s.colors.accent,
                  boxShadow: "0 4px 10px rgba(0,0,0,0.4)",
                  transform: `translate(-50%, -50%) rotate(${n ? -40 : 40}deg) scaleX(${bar(n)})`,
                }}
              />
            ) : null,
          )}
        </div>
        </React.Fragment>
      );
    });
  }

  return (
    <div style={{ position: "relative", width: box.w, height: box.h, overflow: "hidden", background: "#000" }}>
      <div ref={ref} style={{ position: "absolute", inset: 0 }} />
      {content}
      <div style={{ position: "absolute", left: 0, right: 0, top: box.h - 300, textAlign: "center", fontFamily: type.body, fontSize: 22, color: "rgba(255,255,255,0.75)", textShadow: "0 1px 3px #000" }}>
        Imagery: NASA Blue Marble (GIBS) · Borders: Natural Earth
      </div>
    </div>
  );
};
