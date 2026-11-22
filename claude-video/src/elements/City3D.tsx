import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cancelRender, continueRender, delayRender, interpolate, random, staticFile } from "remotion";
import * as THREE from "three";
import { usePop, useScene, useSteppedSceneFrame, useStyle } from "../lib/context";
import { useType } from "../paper/text";
import { luminance, resolveColor } from "../styles/presets";
import { FPS } from "../lib/resolve";
import { buildCity, buildMapCity, CITY_COLORS, getWindowTexture, ribbon, type City, type CityMap } from "../three/city";
import { Stage } from "../three/Stage";
import { useItemTimes } from "./IconElements";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

type P = ElementProps<"city-3d">;
type Vec3 = [number, number, number];
const FOV = 30;
const FAR = 400;
const SHOTS = {
  establish: { pitch: 36, dist: 82 },
  overhead: { pitch: 66, dist: 72 },
  close: { pitch: 30, dist: 40 },
  street: { pitch: 12, dist: 20 },
};
const ease = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
};

const cameraFor = (p: P, u: number) => {
  const e = ease(u);
  let { pitch, dist } = SHOTS[p.shot];
  let yaw = p.yaw;
  if (p.move === "drift") (yaw += e * 8), (dist *= 1 - 0.06 * e);
  if (p.move === "push-in") dist *= 1.25 - 0.4 * e;
  if (p.move === "pull-out") dist *= 0.85 + 0.4 * e;
  if (p.move === "orbit") yaw += -25 + 50 * e;
  if (p.move === "rise") pitch += -14 + 14 * e;
  const to = p.focusTo ?? (p.move === "pan" ? [p.focus[0] + 12, p.focus[1]] : p.focus);
  const fx = p.focus[0] + (to[0] - p.focus[0]) * e;
  const fz = p.focus[1] + (to[1] - p.focus[1]) * e;
  const P = (pitch * Math.PI) / 180;
  const Y = (yaw * Math.PI) / 180;
  const position: Vec3 = [fx + dist * Math.cos(P) * Math.sin(Y), dist * Math.sin(P), fz + dist * Math.cos(P) * Math.cos(Y)];
  return { position, lookAt: [fx, 0, fz] as Vec3, dist };
};

type XZ = [number, number];
type XYZ = [number, number, number];
/** Point + unit direction at arc length `s` along a 2D or 3D polyline. */
const sampler = (pts: XZ[], pts3d?: XYZ[]) => {
  const cum = [0];
  const src: XYZ[] = pts3d ?? pts.map(([x, z]) => [x, 0.17, z]);
  src.slice(1).forEach((p, i) => cum.push(cum[i] + Math.hypot(p[0] - src[i][0], p[2] - src[i][2])));
  const total = cum[cum.length - 1];
  return {
    total,
    at: (s: number) => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const a = src[i - 1];
      const b = src[i];
      const len = cum[i] - cum[i - 1] || 1;
      const t = (s - cum[i - 1]) / len;
      const dx = (b[0] - a[0]) / len;
      const dy = (b[1] - a[1]) / len;
      const dz = (b[2] - a[2]) / len;
      return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + (b[2] - a[2]) * t, dx, dy, dz };
    },
  };
};

const Traffic: React.FC<{ city: City; f: number; density: number; speed: number }> = ({ city, f, density, speed }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const cars = useMemo(
    () =>
      city.lanes.flatMap((lane, li) => {
        const path = sampler(lane.pts, lane.pts3d);
        const n = Math.max(1, Math.round(lane.count * density));
        return Array.from({ length: n }, (_, i) => {
          const bus = random(`car${li}-${i}-bus`) < 0.08;
          const pool = bus ? CITY_COLORS.bus : CITY_COLORS.cars;
          const offset = ((i + random(`car${li}-${i}`) * 0.6) / n) * path.total;
          return { lane, path, offset, len: bus ? 1.3 : 0.52, color: pool[Math.floor(random(`car${li}-${i}-c`) * pool.length)] };
        });
      }),
    [city, density],
  );
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    cars.forEach((car, i) => {
      const L = car.path.total;
      const p = car.path.at((((car.offset + car.lane.dir * car.lane.speed * speed * f) % L) + L) % L);
      o.position.set(p.x - p.dz * car.lane.offset, car.lane.pts3d ? p.y : (car.lane.y ?? 0.17), p.z + p.dx * car.lane.offset);
      o.rotation.set(0, Math.atan2(-p.dz, p.dx), 0);
      o.scale.set(car.len, 0.24, 0.3);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(car.color));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [cars, f, speed]);
  return (
    <instancedMesh key={cars.length} ref={ref} args={[undefined, undefined, cars.length]} castShadow receiveShadow>
      <boxGeometry />
      <meshStandardMaterial roughness={0.6} />
    </instancedMesh>
  );
};

/** A route line that draws itself along `path` (0 → 1 = progress), following 3D road/flyover elevation. */
const RouteLine: React.FC<{ path: XZ[]; progress: number; color: string; elevationAt?: (x: number, z: number) => number }> = ({
  path,
  progress,
  color,
  elevationAt,
}) => {
  const geo = useMemo(() => {
    const smp = sampler(path);
    const end = smp.total * progress;
    if (end < 0.05) return null;
    const step = 0.3;
    const pts: XZ[] = [];
    for (let s = 0; s < end; s += step) {
      const p = smp.at(s);
      pts.push([p.x, p.z]);
    }
    const pEnd = smp.at(end);
    pts.push([pEnd.x, pEnd.z]);
    if (pts.length < 2) return null;
    const v = pts.map(([x, z]) => new THREE.Vector3(x, elevationAt ? elevationAt(x, z) : 0, z));
    return { line: ribbon(v, 0.36, 0, 0.08, 0.16), edge: ribbon(v, 0.5, 0, 0.07, 0.14) };
  }, [path, progress, elevationAt]);
  if (!geo) return null;
  return (
    <>
      <mesh geometry={geo.edge}>
        <meshStandardMaterial color="#ffffff" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geo.line}>
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.45} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
};

const mapCache = new Map<string, Promise<CityMap>>();
const loadedMaps = new Map<string, CityMap>();
/** Loads map.json once per path; holds the render until it is there. */
const useCityMap = (src: string | undefined) => {
  // Already loaded (later scenes) → use it in the first render, so no frame is drawn without the city.
  const [map, setMap] = useState<CityMap | null>(() => (src ? (loadedMaps.get(src) ?? null) : null));
  const [handle] = useState(() => (src && !map ? delayRender(`city map ${src}`) : null));
  useEffect(() => {
    if (!src || handle === null) return;
    let p = mapCache.get(src);
    if (!p) {
      p = fetch(staticFile(src)).then((r) => {
        if (!r.ok) throw new Error(`city-3d: ${src} not found — run \`pnpm map <slug>\``);
        return r.json() as Promise<CityMap>;
      });
      mapCache.set(src, p);
    }
    p.then((m) => {
      loadedMaps.set(src, m);
      setMap(m);
    }).catch((e) => cancelRender(e));
  }, [src, handle]);
  // Release only after the commit that mounts the canvas, which registers its own delayRender first.
  useEffect(() => {
    if (map && handle !== null) continueRender(handle);
  }, [map, handle]);
  return map;
};

const Train: React.FC<{ city: City; f: number; speed: number; focus?: [number, number]; frames: number }> = ({ city, f, speed, focus, frames }) => {
  const rail = city.rail;
  if (!rail) return null;
  // Generic city: start just before the bend. Map: pass the rail point nearest the camera focus mid-scene.
  const k = city.trainScale;
  const cars = Math.round(4 / k);
  const gap = 2.15 * k;
  let start = 30;
  if (focus) {
    const n = Math.ceil(city.railLength);
    let best = Infinity;
    for (let i = 0; i <= n; i++) {
      const q = rail.getPointAt(i / n);
      const d = Math.hypot(q.x - focus[0], q.z - focus[1]);
      if (d < best) [best, start] = [d, i + 10 + cars * gap * 0.5 - (speed * frames) / 2];
    }
  }
  const loop = city.railLength + 30;
  const head = ((((start + f * speed) % loop) + loop) % loop) - 10;
  return (
    <>
      {Array.from({ length: cars }, (_, c) => {
        const s = head - c * gap;
        if (s < 0.1 || s > city.railLength - 0.1) return null;
        const p = rail.getPointAt(s / city.railLength);
        const t = rail.getTangentAt(s / city.railLength);
        return (
          <group key={c} position={[p.x, p.y + city.trainY, p.z]} rotation={[0, Math.atan2(t.x, t.z) - Math.PI / 2, 0]} scale={k}>
            <mesh castShadow>
              <boxGeometry args={[2.0, 0.62, 0.66]} />
              <meshStandardMaterial color="#f4f1ea" roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.08, 0]}>
              <boxGeometry args={[2.02, 0.16, 0.68]} />
              <meshStandardMaterial color="#2a3140" roughness={0.4} />
            </mesh>
            <mesh position={[0, -0.18, 0]}>
              <boxGeometry args={[2.02, 0.07, 0.68]} />
              <meshStandardMaterial color="#d23a2e" />
            </mesh>
          </group>
        );
      })}
    </>
  );
};

export const City3D: React.FC<ElementComponentProps<P>> = ({ p, t, box, el }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const { scene } = useScene();
  const f = useSteppedSceneFrame();
  const map = useCityMap(p.map);
  const city = useMemo(() => (p.map ? map && buildMapCity(map, p.map) : buildCity(p.layout)), [map, p.map, p.layout]);
  const tex = useMemo(() => getWindowTexture(), []);
  const cam = cameraFor(p, f / scene.durationInFrames);
  const ground = s.three.background;
  const labelTimes = useItemTimes(p.labels.length, 0.4, p.labels.map((l) => l.enterAt ?? "start"), el.enterFrame);
  const markTimes = useItemTimes(p.marks.length, 0.4, p.marks.map((m) => m.enterAt ?? "start"), el.enterFrame);
  const routeTimes = useItemTimes(p.routes.length, 0.6, p.routes.map((r) => r.enterAt ?? "start"), el.enterFrame);

  const projector = useMemo(() => new THREE.PerspectiveCamera(FOV, box.w / box.h, 0.1, FAR), [box.w, box.h]);
  projector.position.set(...cam.position);
  projector.lookAt(...cam.lookAt);
  projector.updateMatrixWorld();

  if (!city) return null;
  const blurMask = (dir: "top" | "bottom") => `linear-gradient(to ${dir}, transparent ${dir === "top" ? 62 : 52}%, black)`;

  return (
    <div style={{ position: "relative", width: box.w, height: box.h, overflow: "hidden" }}>
      <Stage width={box.w} height={box.h} style={s} camera={{ ...cam, fov: FOV, far: FAR }} light={[-22, 50, 26]} shadowRange={46}>
        <fog attach="fog" args={[ground, cam.dist * 1.05, cam.dist * 2.2]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[400, 400]} />
          <meshStandardMaterial color={ground} roughness={1} />
        </mesh>
        {city.meshes.map((m, i) => (
          <mesh key={i} geometry={m.geometry} castShadow receiveShadow>
            <meshStandardMaterial color={m.color} map={m.windows ? tex : null} roughness={0.9} side={m.doubleSide ? THREE.DoubleSide : THREE.FrontSide} />
          </mesh>
        ))}
        {p.traffic && <Traffic city={city} f={f} density={p.density} speed={p.trafficSpeed} />}
        {p.routes.map((r, i) => {
          const k = interpolate(t - routeTimes[i], [0, r.seconds * FPS], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          return k > 0 ? <RouteLine key={i} path={r.path} progress={k} color={resolveColor(s, r.color, "highlight")} elevationAt={city.elevationAt} /> : null;
        })}
        {p.train && <Train city={city} f={f} speed={p.trainSpeed} focus={p.map ? p.focus : undefined} frames={scene.durationInFrames} />}
        {p.marks.map((m, i) => {
          const k = pop(t - markTimes[i], { damping: 14 });
          if (k <= 0) return null;
          const pulse = 0.5 + Math.sin((t - markTimes[i]) / 7) * 0.12;
          return (
            <mesh key={i} position={[m.x, (m.h * k) / 2, m.z]} scale={[1, Math.max(0.001, k), 1]}>
              <boxGeometry args={[m.w, m.h, m.d]} />
              <meshStandardMaterial color={resolveColor(s, m.color, "highlight")} transparent opacity={pulse} depthWrite={false} />
            </mesh>
          );
        })}
      </Stage>
      {p.blur > 0 &&
        (["top", "bottom"] as const).map((d) => (
          <div
            key={d}
            style={{
              position: "absolute",
              inset: 0,
              backdropFilter: `blur(${p.blur}px)`,
              WebkitMaskImage: blurMask(d === "top" ? "top" : "bottom"),
              maskImage: blurMask(d === "top" ? "top" : "bottom"),
            }}
          />
        ))}
      {p.labels.map((l, i) => {
        const k = pop(t - labelTimes[i], { damping: 12 });
        if (k <= 0) return null;
        const v = new THREE.Vector3(l.x, l.y, l.z).project(projector);
        if (v.z > 1) return null;
        const x = ((v.x + 1) / 2) * box.w;
        const y = ((1 - v.y) / 2) * box.h;
        const lift = l.lift * k;
        return (
          <div key={i} style={{ position: "absolute", left: x, top: y, opacity: Math.min(1, k * 2) }}>
            <div style={{ position: "absolute", left: -1.5, top: -lift, width: 3, height: lift, background: "#ffffff" }} />
            <div style={{ position: "absolute", left: -9, top: -9, width: 18, height: 18, borderRadius: 9, background: s.colors.highlight, border: "3px solid #ffffff", boxSizing: "border-box" }} />
            <div
              style={{
                position: "absolute",
                left: 0,
                top: -lift,
                transform: `translate(-50%, -100%) scale(${0.7 + 0.3 * k})`,
                whiteSpace: "nowrap",
                background: s.colors.ink,
                color: "#ffffff",
                fontFamily: type.body,
                fontWeight: type.bodyWeight,
                fontSize: 34,
                padding: "10px 20px",
                borderRadius: 14,
                border: "3px solid rgba(255,255,255,0.85)",
              }}
            >
              {l.text}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const Headline: React.FC<ElementComponentProps<ElementProps<"headline">>> = ({ p, t, box }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const k = pop(t, { damping: 14 });
  const fs = { s: 52, m: 64, l: 88, xl: 112 }[p.size];
  const marks = p.highlight.map((h) => h.toLowerCase());
  const center = p.align === "center";
  const fg = resolveColor(s, p.color, "ink");
  const glow = (luminance(fg) ?? 0) > 0.5 ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.9)";
  return (
    <div
      style={{
        width: box.w,
        display: "flex",
        flexDirection: "column",
        alignItems: center ? "center" : "flex-start",
        gap: 18,
        transform: `translateY(${(1 - k) * 40}px)`,
        opacity: Math.min(1, k * 2),
      }}
    >
      {p.tag && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, background: s.colors.ink, color: "#ffffff", padding: "8px 18px", borderRadius: 10, fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: 28, letterSpacing: 1, textTransform: "uppercase" }}>
          <span style={{ width: 16, height: 16, borderRadius: 3, background: s.colors.highlight }} />
          {p.tag}
        </div>
      )}
      {/* A flex gap, not a trailing margin per word: centred lines stay centred. */}
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: center ? "center" : "flex-start", columnGap: "0.24em", fontFamily: type.display, fontWeight: type.displayWeight, fontSize: fs, lineHeight: 1.18, color: fg, textShadow: `0 0 18px ${glow}, 0 0 4px ${glow}` }}>
        {p.text.split(/\s+/).map((w, i) => {
          const hit = marks.some((m) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").startsWith(m));
          const hk = interpolate(t, [6 + i * 1.5, 12 + i * 1.5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          return (
            // The highlight box sticks out 0.14em on each side; the margin keeps that much air around it.
            <span key={i} style={{ position: "relative", display: "inline-block", margin: hit ? "0 0.14em" : undefined }}>
              {hit && (
                <span
                  style={{
                    position: "absolute",
                    inset: "0.02em -0.14em -0.02em",
                    background: s.colors.highlight,
                    borderRadius: "0.16em",
                    transform: `scaleX(${hk})`,
                    transformOrigin: "left",
                    boxShadow: "0 4px 0 rgba(0,0,0,0.12)",
                  }}
                />
              )}
              <span style={{ position: "relative", color: hit ? s.colors.highlightInk : undefined, textShadow: hit ? "none" : undefined }}>{w}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
};
