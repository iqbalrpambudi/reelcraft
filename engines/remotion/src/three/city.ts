// Procedural low-poly miniature city for the city-3d element. Pure three.js (no React).
// Built once per layout seed and cached, so every scene that uses the same `layout` shows the same city.
// World map (units ≈ 5 m): highway along x at z=0, avenue along z at x=0, elevated rail curving
// from the highway (west) onto the avenue (north) around (-4, -3). The city spans ±40 on both axes.
import { random } from "remotion";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const PITCH = 8;
export const HALF = 5;
export const SPAN = PITCH * HALF;
export const DECK_Y = 2.6;
const ROAD = 1.4;
const HIGHWAY = 4.6;
const AVENUE = 2.6;
const ROAD_COLOR = "#585b62";

export const CITY_COLORS = {
  walls: ["#ece6da", "#d9d3c7", "#c9c4bb", "#e6dccb"],
  roofs: ["#e0632c", "#d9572a", "#e8743a"],
  greyRoof: "#bdb7ab",
  trees: ["#6aa548", "#5c9a3f", "#7db356"],
  deck: "#d8d0c0",
  parapet: "#ebe5d8",
  track: "#b4ad9f",
  cars: ["#f4f4f2", "#f4f4f2", "#f4f4f2", "#2b2f38", "#2f6fd0", "#2f6fd0", "#d8452f", "#9aa0a8"],
  bus: ["#e8742d", "#2f6fd0"],
};

const roadWidth = (k: number, along: "x" | "z") => (k === 0 ? (along === "x" ? HIGHWAY : AVENUE) : ROAD);

type XZ = [number, number];
/** Cars drive along `pts`, `offset` units to the left of the line (negative = right), wrapping at the end. */
export type Lane = { pts: XZ[]; pts3d?: [number, number, number][]; offset: number; dir: 1 | -1; count: number; speed: number; y?: number };
export type CityMesh = { geometry: THREE.BufferGeometry; color: string; windows: boolean; doubleSide?: boolean };
export type City = {
  meshes: CityMesh[];
  lanes: Lane[];
  rail?: THREE.CatmullRomCurve3;
  railLength: number;
  /** Train body centre above the rail curve, and its size (map trains are smaller to fit under flyovers). */
  trainY: number;
  trainScale: number;
  elevationAt?: (x: number, z: number) => number;
};

export type MapLandmark = {
  name: string;
  kind: "station" | "mosque" | "school" | "mall" | "hospital";
  pt: XZ;
};

/** map.json written by `pnpm map` (scripts/map.ts). */
export type MapRoad = {
  name: string;
  kind: "major" | "minor" | "local" | "lane" | "construction";
  oneway: boolean;
  bridge: boolean;
  lanes?: number;
  pts: XZ[];
};
export type MapRail = { name: string; elevated: boolean; pts: XZ[] };
export type CityMap = {
  center: [number, number];
  scale: number;
  radius: number;
  roads: MapRoad[];
  water: XZ[][];
  rails?: MapRail[];
  /** [x, z, w, d, h, kind] — kind 0 house, 1 shop, 2 tree (w = radius). */
  buildings: [number, number, number, number, number, number][];
  points: Record<string, XZ>;
  landmarks?: MapLandmark[];
};
export const ROAD_HALF: Record<MapRoad["kind"], number> = { major: 0.75, minor: 0.5, construction: 0.75, local: 0.22, lane: 0.15 };
/** Half width of a railway's ballast bed; elevated viaducts sit at RAIL_DECK. */
export const RAIL_HALF = 0.4;
const RAIL_DECK = 0.7;
// Main roads dark, small streets light, so the road hierarchy reads from far away.
const MAP_ROAD_COLOR: Record<MapRoad["kind"], string> = { major: "#4f5259", minor: "#5d6067", construction: "#b9a27e", local: "#9b9da2", lane: "#acadb0" };

let windowTex: THREE.CanvasTexture | null = null;
/** One window bay (0.5 x 0.45 units), tinted by the wall color. */
export const getWindowTexture = () => {
  if (windowTex) return windowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#8a93a3";
  g.fillRect(14, 16, 36, 30);
  g.fillStyle = "#b9c0cc";
  g.fillRect(14, 16, 36, 6);
  windowTex = new THREE.CanvasTexture(c);
  windowTex.wrapS = windowTex.wrapT = THREE.RepeatWrapping;
  windowTex.colorSpace = THREE.SRGBColorSpace;
  return windowTex;
};

const box = (w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0, windows = false) => {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let face = 0; face < 6; face++) {
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      if (!windows || face === 2 || face === 3) uv.setXY(i, 0.04, 0.04); // blank wall area of the texture
      else uv.setXY(i, uv.getX(i) * ((face < 2 ? d : w) / 0.5), uv.getY(i) * (h / 0.45));
    }
  }
  g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
};

export type RibbonOptions = {
  groundBase?: boolean;
  startTangent?: THREE.Vector2;
  endTangent?: THREE.Vector2;
};

/** Box-section strip that follows a 3D path (respects per-vertex p.y elevation and closes start/end caps). */
export const ribbon = (
  pts: THREE.Vector3[],
  half: number,
  offset: number,
  y0: number,
  y1: number,
  opts?: RibbonOptions,
) => {
  const out: number[] = [];
  const corners = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let t: THREE.Vector2;
    let miter = 1;
    if (i === 0 && opts?.startTangent) {
      t = opts.startTangent.clone().normalize();
    } else if (i === pts.length - 1 && opts?.endTangent) {
      t = opts.endTangent.clone().normalize();
    } else if (i > 0 && i < pts.length - 1) {
      const t1 = new THREE.Vector2(p.x - a.x, p.z - a.z);
      const t2 = new THREE.Vector2(b.x - p.x, b.z - p.z);
      if (t1.lengthSq() > 1e-6) t1.normalize();
      if (t2.lengthSq() > 1e-6) t2.normalize();
      const bis = new THREE.Vector2(t1.x + t2.x, t1.y + t2.y);
      if (bis.lengthSq() > 1e-4) {
        bis.normalize();
        t = bis;
        miter = Math.min(1.5, 1 / Math.max(0.55, Math.abs(t1.x * bis.x + t1.y * bis.y)));
      } else {
        t = new THREE.Vector2(b.x - a.x, b.z - a.z).normalize();
      }
    } else {
      t = new THREE.Vector2(b.x - a.x, b.z - a.z);
      if (t.lengthSq() > 1e-6) t.normalize();
      else t.set(1, 0);
    }
    const n = new THREE.Vector2(-t.y, t.x);
    const lOff = (offset + half) * miter;
    const rOff = (offset - half) * miter;
    const l = [p.x + n.x * lOff, p.z + n.y * lOff];
    const r = [p.x + n.x * rOff, p.z + n.y * rOff];
    const yt = p.y + y1;
    const yb = opts?.groundBase ? 0.005 : p.y + y0;
    return { lt: [l[0], yt, l[1]], rt: [r[0], yt, r[1]], lb: [l[0], yb, l[1]], rb: [r[0], yb, r[1]] };
  });
  const quad = (a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...b, ...d, ...c);
  if (corners.length >= 2) {
    const c0 = corners[0];
    const cN = corners[corners.length - 1];
    quad(c0.rt, c0.lt, c0.rb, c0.lb);
    quad(cN.lt, cN.rt, cN.lb, cN.rb);
  }
  for (let i = 0; i < corners.length - 1; i++) {
    const p = corners[i];
    const q = corners[i + 1];
    quad(p.lt, p.rt, q.lt, q.rt);
    quad(p.lb, q.lb, p.rb, q.rb);
    quad(p.lt, q.lt, p.lb, q.lb);
    quad(p.rt, p.rb, q.rt, q.rb);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((out.length / 3) * 2).fill(0.04), 2));
  g.computeVertexNormals();
  return g;
};

/** Dashed line strip along a 3D path (follows p.y slope + yOffset) for road lane markings. */
export const dashedRibbon = (
  pts: THREE.Vector3[],
  half: number,
  offset: number,
  yOffset: number,
  dashLen = 0.5,
  gapLen = 0.4,
) => {
  if (pts.length < 2) return null;
  const cum = [0];
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
    cum.push(cum[i] + seg);
  }
  const total = cum[cum.length - 1];
  if (total < 0.35) return null;

  const pointAt = (s: number) => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const a = pts[i - 1];
    const b = pts[i];
    const seg = cum[i] - cum[i - 1] || 1;
    const t = Math.max(0, Math.min(1, (s - cum[i - 1]) / seg));
    const tx = (b.x - a.x) / seg;
    const tz = (b.z - a.z) / seg;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      nx: -tz,
      nz: tx,
    };
  };

  const out: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) =>
    out.push(...a, ...b, ...c, ...b, ...d, ...c);

  for (let s = 0.18; s + 0.1 < total; s += dashLen + gapLen) {
    const sEnd = Math.min(s + dashLen, total - 0.08);
    if (sEnd - s < 0.1) continue;
    const p1 = pointAt(s);
    const p2 = pointAt(sEnd);
    const y1 = p1.y + yOffset;
    const y2 = p2.y + yOffset;

    const l1 = [p1.x + p1.nx * (offset + half), y1, p1.z + p1.nz * (offset + half)];
    const r1 = [p1.x + p1.nx * (offset - half), y1, p1.z + p1.nz * (offset - half)];
    const l2 = [p2.x + p2.nx * (offset + half), y2, p2.z + p2.nz * (offset + half)];
    const r2 = [p2.x + p2.nx * (offset - half), y2, p2.z + p2.nz * (offset - half)];

    quad(l1, r1, l2, r2);
  }

  if (out.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((out.length / 3) * 2).fill(0.04), 2));
  g.computeVertexNormals();
  return g;
};

const cache = new Map<string, City>();

/** Collects geometry per material and offers the shared building blocks (trees, buildings). */
const builder = (seed: string) => {
  const rnd = (k: string) => random(`${seed}-${k}`);
  const groups = new Map<string, { geos: THREE.BufferGeometry[]; color: string; windows: boolean; doubleSide?: boolean }>();
  const add = (color: string, g: THREE.BufferGeometry, windows = false, doubleSide = false) => {
    const key = `${color}-${windows}-${doubleSide}-${g.index ? "i" : "n"}`;
    if (!groups.has(key)) groups.set(key, { geos: [], color, windows, doubleSide });
    groups.get(key)!.geos.push(g);
  };
  const pick = <T,>(arr: T[], k: string) => arr[Math.floor(rnd(k) * arr.length) % arr.length];
  const tree = (x: number, z: number, r: number, k: string) => {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.rotateY(rnd(`${k}-ry`) * 6);
    g.translate(x, r * 0.95 + 0.12, z);
    add(pick(CITY_COLORS.trees, `${k}-c`), g);
    add("#8a6a4a", box(0.08, 0.3, 0.08, x, 0.15, z));
  };
  const building = (x: number, z: number, w: number, d: number, h: number, k: string, roof?: string) => {
    add(pick(CITY_COLORS.walls, `${k}-w`), box(w, h, d, x, h / 2, z, 0, true), true);
    add(roof ?? pick(CITY_COLORS.roofs, `${k}-r`), box(w + 0.06, 0.1, d + 0.06, x, h + 0.05, z));
  };
  const mosque = (x: number, z: number, k: string) => {
    add("#f5f2ea", box(2.2, 1.1, 2.2, x, 0.55, z, 0, true), true);
    add("#e3ded2", box(1.4, 0.25, 1.4, x, 1.22, z));
    const dome = new THREE.SphereGeometry(0.75, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.translate(x, 1.35, z);
    add("#287241", dome);
    add("#dfa434", box(0.06, 0.45, 0.06, x, 2.3, z));
    const mx = x + 1.2, mz = z - 1.2;
    add("#ede7dc", box(0.38, 2.5, 0.38, mx, 1.25, mz));
    add("#dfa434", box(0.5, 0.08, 0.5, mx, 2.0, mz));
    const cap = new THREE.ConeGeometry(0.28, 0.55, 8);
    cap.translate(mx, 2.75, mz);
    add("#287241", cap);
    tree(x - 1.4, z + 1.2, 0.38, `${k}-t1`);
    tree(x + 1.4, z + 1.2, 0.38, `${k}-t2`);
  };
  /** Tracks run along local x at local z = -1.5. `rot` turns it onto a real railway; `real` = that railway is drawn already,
   *  so skip the toy tracks and lift the canopy over the train. */
  const station = (x: number, z: number, k: string, rot = 0, real = false) => {
    const at = (g: THREE.BufferGeometry) => g.rotateY(rot).translate(x, 0, z);
    add("#ded9ce", at(box(3.4, 0.9, 1.6, 0, 0.45, 0, 0, true)), true);
    add("#7c838d", at(box(3.6, 0.1, 1.8, 0, 0.95, 0)));
    add("#19488a", at(box(2.6, 0.22, 0.08, 0, 1.1, 0.85)));
    const canopyY = real ? 1.0 : 0.65;
    add("#959ca7", at(box(4.6, 0.08, real ? 1.3 : 1.0, 0, canopyY, -1.5)));
    for (const px of [-1.8, -0.6, 0.6, 1.8]) {
      for (const pz of real ? [-0.9, -2.1] : [-1.5]) add("#4b5058", at(box(0.08, canopyY, 0.08, px, canopyY / 2, pz)));
    }
    if (real) return;
    add("#bfb8ab", at(box(4.8, 0.2, 1.2, 0, 0.1, -1.5)));
    for (const tz of [-1.3, -1.7]) {
      add("#555960", at(box(5.2, 0.04, 0.08, 0, 0.03, tz)));
    }
  };
  const school = (x: number, z: number, k: string) => {
    add("#ebe5da", box(2.6, 1.0, 1.2, x, 0.5, z, 0, true), true);
    add("#c6562b", box(2.7, 0.12, 1.3, x, 1.06, z));
    add("#ebe5da", box(1.0, 0.9, 1.8, x - 1.3, 0.45, z + 1.1, 0, true), true);
    add("#c6562b", box(1.1, 0.12, 1.9, x - 1.3, 0.96, z + 1.1));
    add("#3f7c4f", box(1.6, 0.02, 1.2, x + 1.0, 0.015, z + 1.0));
    add("#f4f1ea", box(1.5, 0.025, 0.04, x + 1.0, 0.02, z + 0.45));
    add("#f4f1ea", box(1.5, 0.025, 0.04, x + 1.0, 0.02, z + 1.55));
    add("#f4f1ea", box(0.04, 0.025, 1.1, x + 0.28, 0.02, z + 1.0));
    add("#f4f1ea", box(0.04, 0.025, 1.1, x + 1.72, 0.02, z + 1.0));
    add("#d4cec2", box(0.04, 1.3, 0.04, x + 0.1, 0.65, z + 0.5));
    add("#d83a2b", box(0.18, 0.12, 0.02, x + 0.2, 1.18, z + 0.5));
  };
  const mall = (x: number, z: number, k: string) => {
    add("#eee9df", box(3.8, 0.75, 3.2, x, 0.375, z, 0, true), true);
    add("#d6cfc2", box(3.9, 0.08, 3.3, x, 0.79, z));
    add("#e2dcd0", box(2.8, 0.65, 2.4, x - 0.2, 1.15, z - 0.2, 0, true), true);
    add("#5b93c7", box(1.8, 0.4, 1.4, x - 0.2, 1.65, z - 0.2));
    add("#5b9643", box(1.1, 0.04, 1.3, x + 1.1, 0.82, z + 0.7));
    tree(x + 0.8, z + 0.6, 0.28, `${k}-rt1`);
    tree(x + 1.3, z + 0.9, 0.26, `${k}-rt2`);
  };
  const hospital = (x: number, z: number, k: string) => {
    add("#f6f7fa", box(2.6, 1.3, 1.5, x, 0.65, z, 0, true), true);
    add("#959da8", box(2.7, 0.08, 1.6, x, 1.34, z));
    add("#f6f7fa", box(1.2, 0.75, 1.1, x + 1.3, 0.375, z + 0.9, 0, true), true);
    add("#d6352b", box(1.3, 0.06, 1.2, x + 1.3, 0.78, z + 0.9));
    add("#d6352b", box(0.12, 0.45, 0.04, x - 0.5, 1.45, z + 0.76));
    add("#d6352b", box(0.45, 0.12, 0.04, x - 0.5, 1.45, z + 0.76));
  };
  const meshes = (): CityMesh[] =>
    [...groups.values()].map((g) => ({ geometry: mergeGeometries(g.geos), color: g.color, windows: g.windows, doubleSide: g.doubleSide }));
  return { rnd, add, tree, building, mosque, station, school, mall, hospital, meshes };
};

export const buildCity = (seed: string): City => {
  const hit = cache.get(seed);
  if (hit) return hit;
  const { rnd, add, tree, building, meshes: finish } = builder(seed);

  const rail = new THREE.CatmullRomCurve3(
    [[-46, 0], [-16, 0], [-8, -0.6], [-2.6, -4.4], [-0.4, -10], [0, -18], [0, -46]].map(([x, z]) => new THREE.Vector3(x, 0, z)),
  );
  const railPts = rail.getSpacedPoints(240);
  const railLength = rail.getLength();

  // Roads + markings
  const len = SPAN * 2 + 8;
  for (let k = -HALF; k <= HALF; k++) {
    const wz = roadWidth(k, "x");
    const wx = roadWidth(k, "z");
    add(ROAD_COLOR, box(len, 0.04, wz, 0, 0.02, k * PITCH));
    add(ROAD_COLOR, box(wx, 0.04, len, k * PITCH, 0.03, 0));
  }
  for (let s = -SPAN - 4; s < SPAN + 4; s += 1.5) {
    for (const z of [-1.25, 1.25]) add("#f2efe8", box(0.7, 0.012, 0.07, s, 0.046, z));
    for (const x of [-0.65, 0.65]) add("#f2efe8", box(0.07, 0.012, 0.7, x, 0.056, s));
  }
  add("#cfc8ba", box(len, 0.14, 0.32, 0, 0.07, 0)); // highway median

  // Elevated rail
  add(CITY_COLORS.deck, ribbon(railPts, 0.78, 0, DECK_Y - 0.42, DECK_Y), false, true);
  for (const o of [-0.7, 0.7]) add(CITY_COLORS.parapet, ribbon(railPts, 0.06, o, DECK_Y, DECK_Y + 0.2), false, true);
  add(CITY_COLORS.track, ribbon(railPts, 0.42, 0, DECK_Y, DECK_Y + 0.03), false, true);
  for (let s = 3; s < railLength; s += 6.5) {
    const p = rail.getPointAt(s / railLength);
    const t = rail.getTangentAt(s / railLength);
    const rot = Math.atan2(t.x, t.z);
    add(CITY_COLORS.deck, box(0.55, DECK_Y - 0.4, 0.55, p.x, (DECK_Y - 0.4) / 2, p.z, rot));
    add(CITY_COLORS.deck, box(1.7, 0.3, 0.6, p.x, DECK_Y - 0.55, p.z, rot));
  }
  const nearRail = (x0: number, x1: number, z0: number, z1: number) =>
    railPts.some((p) => Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(z0 - p.z, 0, p.z - z1)) < 1.4);

  // Blocks
  for (let i = -HALF; i < HALF; i++) {
    for (let j = -HALF; j < HALF; j++) {
      const x0 = i * PITCH + roadWidth(i, "z") / 2 + 0.3;
      const x1 = (i + 1) * PITCH - roadWidth(i + 1, "z") / 2 - 0.3;
      const z0 = j * PITCH + roadWidth(j, "x") / 2 + 0.3;
      const z1 = (j + 1) * PITCH - roadWidth(j + 1, "x") / 2 - 0.3;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const r = Math.hypot(cx, cz);
      const k = `b${i},${j}`;
      const u = rnd(k);
      const kind = nearRail(x0, x1, z0, z1)
        ? u < 0.5 ? "park" : "kampung"
        : r < 20
          ? u < 0.3 ? "tower" : u < 0.75 ? "midrise" : u < 0.85 ? "park" : "kampung"
          : u < 0.45 ? "kampung" : u < 0.8 ? "midrise" : u < 0.9 ? "park" : "tower";

      if (kind === "kampung") {
        for (let a = x0 + 0.4; a < x1 - 0.2; a += 0.78) {
          for (let b = z0 + 0.4; b < z1 - 0.2; b += 0.78) {
            const hk = `${k}-${a.toFixed(1)},${b.toFixed(1)}`;
            if (rnd(`${hk}-gap`) < 0.14) continue;
            const s = 0.52 + rnd(`${hk}-s`) * 0.18;
            building(a + (rnd(`${hk}-x`) - 0.5) * 0.12, b + (rnd(`${hk}-z`) - 0.5) * 0.12, s, s * (0.9 + rnd(`${hk}-d`) * 0.3), 0.28 + rnd(`${hk}-h`) * 0.2, hk);
          }
        }
      } else if (kind === "park") {
        const n = 7 + Math.floor(rnd(`${k}-n`) * 8);
        for (let t = 0; t < n; t++) {
          tree(x0 + 0.5 + rnd(`${k}-tx${t}`) * (x1 - x0 - 1), z0 + 0.5 + rnd(`${k}-tz${t}`) * (z1 - z0 - 1), 0.35 + rnd(`${k}-tr${t}`) * 0.3, `${k}-t${t}`);
        }
      } else {
        // midrise: a 2x2 grid of buildings; tower: one tall one plus a low annex
        const tall = kind === "tower";
        const cells = tall ? [[0, 0, 1, 0.62]] : [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
        if (tall) cells.push([0, 0.66, 1, 0.34]);
        cells.forEach(([fx, fz, fw, fd], c) => {
          const ck = `${k}-c${c}`;
          if (!tall && rnd(`${ck}-skip`) < 0.18) {
            tree(x0 + (fx + fw / 2) * (x1 - x0), z0 + (fz + fd / 2) * (z1 - z0), 0.5, ck);
            return;
          }
          const w = fw * (x1 - x0) - 0.4;
          const d = fd * (z1 - z0) - 0.4;
          const h = tall && c === 0 ? 3.5 + rnd(`${ck}-h`) * 4.5 : 0.9 + rnd(`${ck}-h`) * 1.6;
          const roof = tall && c === 0 ? CITY_COLORS.greyRoof : undefined;
          building(x0 + (fx + fw / 2) * (x1 - x0), z0 + (fz + fd / 2) * (z1 - z0), w, d, h, ck, roof);
        });
      }
    }
  }

  // Tree rows along the highway and the avenue
  for (let s = -SPAN; s < SPAN; s += 1.3) {
    const onCross = (v: number) => Math.abs(((v % PITCH) + PITCH) % PITCH) < 1.2 || Math.abs(((v % PITCH) + PITCH) % PITCH) > PITCH - 1.2;
    if (onCross(s)) continue;
    for (const side of [-1, 1]) {
      const k = `row${s.toFixed(1)}${side}`;
      if (rnd(`${k}-skip`) < 0.25) continue;
      tree(s, side * (HIGHWAY / 2 + 0.55), 0.3 + rnd(`${k}-r`) * 0.12, k);
      if (Math.abs(s) > 2) tree(side * (AVENUE / 2 + 0.55), s, 0.3 + rnd(`${k}-r2`) * 0.12, `${k}a`);
    }
  }

  const meshes = finish();

  const lanes: Lane[] = [];
  for (let k = -HALF; k <= HALF; k++) {
    const big = k === 0;
    for (const [along, offs, count, speed] of [
      ["x", big ? [-1.75, -0.75, 0.75, 1.75] : [-0.35, 0.35], big ? 30 : 5, big ? 0.07 : 0.05],
      ["z", big ? [-0.95, -0.4, 0.4, 0.95] : [-0.35, 0.35], big ? 16 : 5, big ? 0.06 : 0.05],
    ] as const) {
      const L = SPAN + 4;
      const at = k * PITCH;
      const pts: XZ[] = along === "x" ? [[-L, at], [L, at]] : [[at, L], [at, -L]];
      for (const o of offs) lanes.push({ pts, offset: o, dir: o > 0 ? 1 : -1, count, speed: speed * (0.85 + rnd(`lane${along}${k}${o}`) * 0.3) });
    }
  }

  const city = { meshes, lanes, rail, railLength, trainY: DECK_Y + 0.42, trainScale: 1 };
  cache.set(seed, city);
  return city;
};

const ROAD_TOP: Record<MapRoad["kind"], number> = { major: 0.06, minor: 0.05, construction: 0.065, local: 0.04, lane: 0.035 };
export const pathLength = (pts: XZ[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

const ptKey = (x: number, z: number) => `${x.toFixed(2)},${z.toFixed(2)}`;

/** Subdivide polyline so every segment is at most `maxStep` units long, preserving original vertices. */
const subdividePts = (pts: XZ[], maxStep = 0.28): XZ[] => {
  if (pts.length < 2) return pts;
  const out: XZ[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(d / maxStep));
    for (let s = 1; s <= steps; s++) {
      if (s === steps) {
        out.push(b);
      } else {
        const t = s / steps;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }
  return out;
};

/** Distance from point (px, pz) to segment (ax, az)-(bx, bz), plus interpolation parameter t in [0, 1]. */
const distToSeg = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq)) : 0;
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return { dist: Math.hypot(px - cx, pz - cz), t };
};

/** Split a 3D point chain into contiguous sub-chains of length >= 2 where `pred(pt, idx)` is true. */
const filterSubchains = (pts: THREE.Vector3[], pred: (p: THREE.Vector3, idx: number) => boolean): THREE.Vector3[][] => {
  const chains: THREE.Vector3[][] = [];
  let cur: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (pred(pts[i], i)) {
      cur.push(pts[i]);
    } else {
      if (cur.length >= 2) chains.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 2) chains.push(cur);
  return chains;
};

/** City from a real street map (map.json from `pnpm map`). Cached per `key`. */
export const buildMapCity = (map: CityMap, key: string): City => {
  const hit = cache.get(key);
  if (hit) return hit;
  const { rnd, add, tree, building, mosque, station, school, mall, hospital, meshes } = builder(key);
  const v3 = (pts: XZ[]) => pts.map(([x, z]) => new THREE.Vector3(x, 0, z));

  for (const w of map.water) add("#86b9d4", ribbon(v3(w), 0.45, 0, 0.005, 0.02), false, true);

  // Railways: ballast bed, sleepers, two steel rails; viaducts get a deck and piers.
  const rails = (map.rails ?? []).map((r) => ({ ...r, y: r.elevated ? RAIL_DECK : 0, v: r.pts.map(([x, z]) => new THREE.Vector3(x, r.elevated ? RAIL_DECK : 0, z)) }));
  for (const r of rails) {
    add("#a8a196", ribbon(r.v, RAIL_HALF, 0, 0.005, 0.035), false, true);
    const sleepers = dashedRibbon(r.v, RAIL_HALF * 0.7, 0, 0.045, 0.07, 0.13);
    if (sleepers) add("#7b6b59", sleepers, false, true);
    for (const o of [-0.16, 0.16]) add("#5b5f66", ribbon(r.v, 0.025, o, 0.035, 0.075), false, true);
    if (!r.elevated) continue;
    add("#cfc8ba", ribbon(r.v, RAIL_HALF + 0.06, 0, -0.22, 0.005), false, true);
    for (const o of [-1, 1]) add("#e4ded4", ribbon(r.v, 0.04, o * (RAIL_HALF + 0.04), 0, 0.16), false, true);
    const n = Math.floor(pathLength(r.pts) / 3);
    const curve = new THREE.CatmullRomCurve3(r.v);
    for (let i = 1; i < n; i++) {
      const p = curve.getPointAt(i / n);
      add("#c9c2b2", box(0.36, RAIL_DECK - 0.22, 0.36, p.x, (RAIL_DECK - 0.22) / 2, p.z));
    }
  }
  // Keeps flyover piers and ramp walls off the tracks.
  const onRail = (x: number, z: number) =>
    rails.some((r) => !r.elevated && r.pts.slice(1).some((b, i) => distToSeg(x, z, r.pts[i][0], r.pts[i][1], b[0], b[1]).dist < RAIL_HALF + 0.3));
  // shortcut: the train runs on the longest line only and viaducts have no ramps; enough for one line per video.
  const mainRail = rails.reduce<(typeof rails)[number] | undefined>((best, r) => (!best || pathLength(r.pts) > pathLength(best.pts) ? r : best), undefined);
  const rail = mainRail && new THREE.CatmullRomCurve3(mainRail.v);

  // 1. Identify elevated flyover segments and bridge short gaps between multi-span flyovers
  //    (e.g. when a flyover crosses a rail line and a toll road with a short non-bridge OSM way in between).
  const isTollRoad = (r: MapRoad) => r.name.toLowerCase().includes("tol");
  const isFlyover = map.roads.map((r) => {
    if (!r.bridge) return false;
    if (r.kind !== "major" && r.kind !== "minor") return false;
    const len = pathLength(r.pts);
    if (isTollRoad(r) && len < 4.5) return false; // short culvert under toll road
    if (len < 1.2) return false; // tiny stream culvert
    return true;
  });

  for (let pass = 0; pass < 2; pass++) {
    const flyoverVerts = new Set<string>();
    map.roads.forEach((r, i) => {
      if (!isFlyover[i]) return;
      for (const p of r.pts) flyoverVerts.add(ptKey(p[0], p[1]));
    });
    map.roads.forEach((r, i) => {
      if (isFlyover[i]) return;
      if (r.kind !== "major" && r.kind !== "minor") return;
      if (pathLength(r.pts) > 6.5) return;
      const kStart = ptKey(r.pts[0][0], r.pts[0][1]);
      const kEnd = ptKey(r.pts[r.pts.length - 1][0], r.pts[r.pts.length - 1][1]);
      if (flyoverVerts.has(kStart) && flyoverVerts.has(kEnd)) {
        isFlyover[i] = true;
      }
    });
  }

  // 2. Subdivide road polylines and build a road-graph Dijkstra distance field from flyover spans
  //    so approach/exit ramps (tanjakan & turunan) and branching slip roads transition smoothly to ground.
  const subPts = map.roads.map((r) => subdividePts(r.pts, 0.28));
  const adj = new Map<string, { to: string; w: number }[]>();
  const addEdge = (a: string, b: string, w: number) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a)!.push({ to: b, w });
  };

  subPts.forEach((pts) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const ka = ptKey(pts[i][0], pts[i][1]);
      const kb = ptKey(pts[i + 1][0], pts[i + 1][1]);
      const w = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      addEdge(ka, kb, w);
      addEdge(kb, ka, w);
    }
  });

  const Y_BRIDGE = 0.44;
  const PLATEAU = 0.55;
  const RAMP_LEN = 4.8;

  // Seeds: every vertex of a flyover span (dist 0). Extra seeds are added below where a ramp crosses
  // another road without a shared OSM node (grade separation), so the ramp stays at full height there.
  const seeds = new Set<string>();
  subPts.forEach((pts, ri) => {
    if (!isFlyover[ri]) return;
    for (const p of pts) seeds.add(ptKey(p[0], p[1]));
  });

  const runDijkstra = () => {
    const dist = new Map<string, number>();
    const queue: { k: string; d: number }[] = [];
    for (const k of seeds) {
      dist.set(k, 0);
      queue.push({ k, d: 0 });
    }
    while (queue.length > 0) {
      queue.sort((a, b) => a.d - b.d);
      const cur = queue.shift()!;
      if (cur.d > (dist.get(cur.k) ?? Infinity)) continue;
      if (cur.d >= RAMP_LEN) continue;
      for (const edge of adj.get(cur.k) ?? []) {
        const nd = cur.d + edge.w;
        if (nd < RAMP_LEN && nd < (dist.get(edge.to) ?? Infinity)) {
          dist.set(edge.to, nd);
          queue.push({ k: edge.to, d: nd });
        }
      }
    }
    return dist;
  };

  const elevFromDist = (d: number) => {
    if (d <= PLATEAU) return Y_BRIDGE;
    if (d >= RAMP_LEN) return 0;
    const u = (d - PLATEAU) / (RAMP_LEN - PLATEAU);
    return Y_BRIDGE * 0.5 * (1 + Math.cos(Math.PI * u));
  };

  const segCross = (a: XZ, b: XZ, c: XZ, d: XZ): XZ | null => {
    const r = [b[0] - a[0], b[1] - a[1]];
    const s = [d[0] - c[0], d[1] - c[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
    const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) return null;
    return [a[0] + r[0] * t, a[1] + r[1] * t];
  };
  const roadKeys = map.roads.map((r) => new Set(r.pts.map((p) => ptKey(p[0], p[1]))));

  let distMap = runDijkstra();
  let elevOf = (x: number, z: number) => elevFromDist(distMap.get(ptKey(x, z)) ?? Infinity);
  for (let iter = 0; iter < 4; iter++) {
    let added = false;
    map.roads.forEach((hi, hiIdx) => {
      if (hi.kind === "lane" || isTollRoad(hi)) return;
      const hp = subPts[hiIdx];
      for (let i = 0; i < hp.length - 1; i++) {
        const yHi = Math.max(elevOf(hp[i][0], hp[i][1]), elevOf(hp[i + 1][0], hp[i + 1][1]));
        if (yHi < 0.05 || yHi >= Y_BRIDGE - 0.005) continue; // ground road, or already full height
        map.roads.forEach((lo, loIdx) => {
          if (loIdx === hiIdx || lo.kind === "lane") return;
          const lp = lo.pts;
          for (let j = 0; j < lp.length - 1; j++) {
            const x = segCross(hp[i], hp[i + 1], lp[j], lp[j + 1]);
            if (!x) continue;
            // Roads that share a node near the crossing are an at-grade junction, not a crossing.
            const sharesNear = [...roadKeys[hiIdx]].some((k) => {
              if (!roadKeys[loIdx].has(k)) return false;
              const [kx, kz] = k.split(",").map(Number);
              return Math.hypot(kx - x[0], kz - x[1]) < 1.6;
            });
            if (sharesNear) continue;
            const yLo = Math.max(elevOf(lp[j][0], lp[j][1]), elevOf(lp[j + 1][0], lp[j + 1][1]));
            if (yLo > yHi - 0.1) continue; // both elevated (parallel slip ramps), leave as is
            const reach = ROAD_HALF[lo.kind] + ROAD_HALF[hi.kind] + 0.35;
            for (const p of hp) {
              if (Math.hypot(p[0] - x[0], p[1] - x[1]) > reach) continue;
              const k = ptKey(p[0], p[1]);
              if (!seeds.has(k)) {
                seeds.add(k);
                added = true;
              }
            }
          }
        });
        // A ramp over a ground railway (no shared node) also goes to full height there.
        for (const rl of rails) {
          if (rl.elevated) continue;
          for (let j = 0; j < rl.pts.length - 1; j++) {
            const x = segCross(hp[i], hp[i + 1], rl.pts[j], rl.pts[j + 1]);
            if (!x) continue;
            for (const p of hp) {
              const k = ptKey(p[0], p[1]);
              if (Math.hypot(p[0] - x[0], p[1] - x[1]) > RAIL_HALF + ROAD_HALF[hi.kind] + 0.35 || seeds.has(k)) continue;
              seeds.add(k);
              added = true;
            }
          }
        }
      }
    });
    if (!added) break;
    distMap = runDijkstra();
    elevOf = (x: number, z: number) => elevFromDist(distMap.get(ptKey(x, z)) ?? Infinity);
  }

  const roadPts3D: THREE.Vector3[][] = subPts.map((pts) => pts.map(([x, z]) => new THREE.Vector3(x, elevOf(x, z), z)));

  // 3. Compute shared vertex tangents for seamlessly welded road connections + junction discs
  type EndInfo = { ri: number; isStart: boolean; dirOut: THREE.Vector2; kind: MapRoad["kind"]; y: number; x: number; z: number };
  const vertexEnds = new Map<string, EndInfo[]>();
  map.roads.forEach((r, ri) => {
    const pts = roadPts3D[ri];
    if (pts.length < 2) return;
    const p0 = pts[0];
    const p1 = pts[1];
    const pN = pts[pts.length - 1];
    const pPrev = pts[pts.length - 2];
    const kStart = ptKey(p0.x, p0.z);
    const kEnd = ptKey(pN.x, pN.z);
    if (!vertexEnds.has(kStart)) vertexEnds.set(kStart, []);
    vertexEnds.get(kStart)!.push({
      ri,
      isStart: true,
      dirOut: new THREE.Vector2(p1.x - p0.x, p1.z - p0.z).normalize(),
      kind: r.kind,
      y: p0.y,
      x: p0.x,
      z: p0.z,
    });
    if (!vertexEnds.has(kEnd)) vertexEnds.set(kEnd, []);
    vertexEnds.get(kEnd)!.push({
      ri,
      isStart: false,
      dirOut: new THREE.Vector2(pPrev.x - pN.x, pPrev.z - pN.z).normalize(),
      kind: r.kind,
      y: pN.y,
      x: pN.x,
      z: pN.z,
    });
  });

  const startTangents: (THREE.Vector2 | undefined)[] = new Array(map.roads.length);
  const endTangents: (THREE.Vector2 | undefined)[] = new Array(map.roads.length);

  for (const ends of vertexEnds.values()) {
    if (ends.length < 2) continue;
    // Align tangents for collinear/smoothly continuing road pairs of the same kind
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        const a = ends[i];
        const b = ends[j];
        if (a.kind !== b.kind) continue;
        if (a.dirOut.dot(b.dirOut) < -0.35) {
          // Tangent pointing into `a` (away from vertex along `a`) and out of `b`
          const sharedForA = new THREE.Vector2(a.dirOut.x - b.dirOut.x, a.dirOut.y - b.dirOut.y).normalize();
          if (a.isStart) startTangents[a.ri] = sharedForA;
          else endTangents[a.ri] = sharedForA.clone().negate();

          if (b.isStart) startTangents[b.ri] = sharedForA.clone().negate();
          else endTangents[b.ri] = sharedForA;
        }
      }
    }

    // Place circular asphalt & curb junction caps at multi-road intersections so sharp corners never leave a notch
    const mainEnd = ends.reduce((best, cur) => (ROAD_HALF[cur.kind] > ROAD_HALF[best.kind] ? cur : best), ends[0]);
    const half = ROAD_HALF[mainEnd.kind];
    const yTop = ROAD_TOP[mainEnd.kind];
    const disc = new THREE.CylinderGeometry(half, half, yTop - 0.005, 16);
    disc.translate(mainEnd.x, mainEnd.y + (yTop + 0.005) / 2, mainEnd.z);
    add(MAP_ROAD_COLOR[mainEnd.kind], disc);

    if (mainEnd.kind === "major" || mainEnd.kind === "minor") {
      const curbDisc = new THREE.CylinderGeometry(half + 0.055, half + 0.055, yTop - 0.012, 16);
      curbDisc.translate(mainEnd.x, mainEnd.y + (yTop - 0.004) / 2, mainEnd.z);
      add("#b8b2a6", curbDisc);
    }
  }

  // 4. Spatial helper to check if a point (x, z, y) falls inside another road's asphalt footprint
  //    (used to trim edge lines and parapets at intersections/merges and keep bridge piers off lower roads).
  const isInsideOtherRoad = (
    px: number,
    pz: number,
    py: number,
    selfRi: number,
    margin = 0,
    sameLevelOnly = true,
  ) => {
    for (let j = 0; j < map.roads.length; j++) {
      if (j === selfRi) continue;
      const rj = map.roads[j];
      if (rj.kind === "lane") continue;
      const otherHalf = ROAD_HALF[rj.kind] + margin;
      if (otherHalf <= 0) continue;
      const pts = roadPts3D[j];
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        if (
          px < Math.min(a.x, b.x) - otherHalf ||
          px > Math.max(a.x, b.x) + otherHalf ||
          pz < Math.min(a.z, b.z) - otherHalf ||
          pz > Math.max(a.z, b.z) + otherHalf
        ) {
          continue;
        }
        const { dist, t } = distToSeg(px, pz, a.x, a.z, b.x, b.z);
        if (dist < otherHalf) {
          const otherY = a.y + (b.y - a.y) * t;
          if (!sameLevelOnly || Math.abs(py - otherY) < 0.16) {
            return true;
          }
        }
      }
    }
    return false;
  };

  // Helper to check if an elevated point (px, pz) is directly crossing above a ground-level road
  const isAboveGroundRoad = (px: number, pz: number, selfRi: number, margin = 0.25) => {
    for (let j = 0; j < map.roads.length; j++) {
      if (j === selfRi) continue;
      const rj = map.roads[j];
      if (rj.kind !== "major" && rj.kind !== "minor" && rj.kind !== "local") continue;
      const otherHalf = ROAD_HALF[rj.kind] + margin;
      const pts = roadPts3D[j];
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        if (a.y > 0.08 && b.y > 0.08) continue; // not a ground road
        if (
          px < Math.min(a.x, b.x) - otherHalf ||
          px > Math.max(a.x, b.x) + otherHalf ||
          pz < Math.min(a.z, b.z) - otherHalf ||
          pz > Math.max(a.z, b.z) + otherHalf
        ) {
          continue;
        }
        const { dist } = distToSeg(px, pz, a.x, a.z, b.x, b.z);
        if (dist < otherHalf) return true;
      }
    }
    return false;
  };

  // 5. Render roads, curbs, approach/exit ramps, flyover decks, piers, and lane markings
  map.roads.forEach((r, ri) => {
    const pts = roadPts3D[ri];
    if (pts.length < 2) return;
    const closed = r.kind === "construction";
    const y_base = 0.005;
    const y_top = ROAD_TOP[r.kind];
    const half = ROAD_HALF[r.kind];
    const ribbonOpts: RibbonOptions = {
      startTangent: startTangents[ri],
      endTangent: endTangents[ri],
    };

    // Concrete curb / shoulder under major and minor ground segments
    if (r.kind === "major" || r.kind === "minor") {
      add("#b8b2a6", ribbon(pts, half + 0.055, 0, y_base, y_top - 0.008, ribbonOpts), false, true);
    }

    // Continuous asphalt road surface (follows p.y seamlessly from ground up ramps and across flyovers)
    add(MAP_ROAD_COLOR[r.kind], ribbon(pts, half, 0, y_base, y_top, ribbonOpts), false, true);

    // Elevated structure: bridge box-girder deck, solid ramp retaining walls, parapets, and support piers
    const hasElevated = pts.some((p) => p.y > 0.015);
    if (hasElevated) {
      // Continuous concrete deck underside for all elevated/ramp portions
      for (const sub of filterSubchains(pts, (p) => p.y > 0.02)) {
        add("#cfc8ba", ribbon(sub, half + 0.045, 0, -0.09, y_base), false, true);
      }

      // Solid concrete retaining wall / embankment (abutment) under sloped approach & exit ramps
      for (const rampSub of filterSubchains(
        pts,
        (p) => p.y > 0.01 && p.y < Y_BRIDGE - 0.01 && !isAboveGroundRoad(p.x, p.z, ri, 0.2) && !onRail(p.x, p.z),
      )) {
        add("#d5cebf", ribbon(rampSub, half + 0.035, 0, 0, y_base, { groundBase: true }), false, true);
      }

      // Guardrails / parapets on both sides of elevated decks and ramps (trimmed where slip ramps merge!)
      for (const side of [-1, 1]) {
        const pOffset = side * (half + 0.03);
        const parapetChains = filterSubchains(pts, (p, idx) => {
          if (p.y <= 0.035) return false;
          const a = pts[Math.max(0, idx - 1)];
          const b = pts[Math.min(pts.length - 1, idx + 1)];
          const t = new THREE.Vector2(b.x - a.x, b.z - a.z).normalize();
          const nx = -t.y;
          const nz = t.x;
          const ex = p.x + nx * pOffset;
          const ez = p.z + nz * pOffset;
          return !isInsideOtherRoad(ex, ez, p.y, ri, 0.02, true);
        });
        for (const sub of parapetChains) {
          add("#e4ded4", ribbon(sub, 0.045, pOffset, -0.04, y_top + 0.14), false, true);
        }
      }

      // Support piers under open high-level bridge spans (avoiding any ground road underneath)
      for (const spanSub of filterSubchains(pts, (p) => p.y >= Y_BRIDGE - 0.02)) {
        const spanPts: XZ[] = spanSub.map((p) => [p.x, p.z]);
        const spanLen = pathLength(spanPts);
        const step = 3.2;
        for (let s = 1.1; s < spanLen - 0.6; s += step) {
          let cur = 0;
          for (let i = 0; i < spanSub.length - 1; i++) {
            const a = spanSub[i];
            const b = spanSub[i + 1];
            const seg = Math.hypot(b.x - a.x, b.z - a.z);
            if (cur + seg >= s) {
              const t = (s - cur) / (seg || 1);
              const px = a.x + (b.x - a.x) * t;
              const py = a.y + (b.y - a.y) * t;
              const pz = a.z + (b.z - a.z) * t;
              if (!isInsideOtherRoad(px, pz, 0, ri, 0.32, false) && !onRail(px, pz)) {
                const rot = Math.atan2(b.x - a.x, b.z - a.z);
                const pierH = Math.max(0.1, py - 0.08);
                // Pier column + crosshead cap
                add("#c9c2b2", box(0.38, pierH, 0.38, px, pierH / 2, pz, rot));
                add("#d5cebf", box(half * 1.75, 0.09, 0.48, px, py - 0.08, pz, rot));
              }
              break;
            }
            cur += seg;
          }
        }
      }
    }

    if (closed) {
      // Orange/white barriers across both ends of the closed stretch
      for (const [p, q] of [
        [r.pts[0], r.pts[1]],
        [r.pts[r.pts.length - 1], r.pts[r.pts.length - 2]],
      ]) {
        const rot = Math.atan2(q[0] - p[0], q[1] - p[1]);
        for (let b = -1; b <= 1; b++) {
          add(
            b === 0 ? "#f4f1ea" : "#ee7a2b",
            box(0.4, 0.28, 0.12, p[0] + Math.cos(rot) * b * 0.42, 0.2, p[1] - Math.sin(rot) * b * 0.42, rot),
          );
        }
      }
    }

    // Road markings (marka jalan): edge lines (trimmed at intersections!) + centerlines + lane dividers
    const lanes = r.lanes ?? (r.kind === "major" ? 2 : r.kind === "minor" ? 2 : 1);
    const y_mark = y_top + 0.004;

    if (lanes >= 2 || r.kind === "major" || r.kind === "minor") {
      // Solid white edge lines on both sides, automatically trimmed where another road merges/intersects
      for (const side of [-1, 1]) {
        const edgeOffset = side * (half - 0.055);
        const edgeChains = filterSubchains(pts, (p, idx) => {
          const a = pts[Math.max(0, idx - 1)];
          const b = pts[Math.min(pts.length - 1, idx + 1)];
          const t = new THREE.Vector2(b.x - a.x, b.z - a.z).normalize();
          const nx = -t.y;
          const nz = t.x;
          const ex = p.x + nx * edgeOffset;
          const ez = p.z + nz * edgeOffset;
          return !isInsideOtherRoad(ex, ez, p.y, ri, -0.04, true);
        });
        for (const sub of edgeChains) {
          add("#f2efe8", ribbon(sub, 0.015, edgeOffset, y_top, y_mark), false, true);
        }
      }

      // Center & lane divider markings (trimmed inside major intersections so crossings stay clean)
      const markChains = filterSubchains(pts, (p) => !isInsideOtherRoad(p.x, p.z, p.y, ri, -0.18, true));
      for (const sub of markChains) {
        if (!r.oneway && lanes >= 4) {
          // Double solid yellow centerline + dashed white lane dividers
          add("#f5b82e", ribbon(sub, 0.012, -0.028, y_top, y_mark), false, true);
          add("#f5b82e", ribbon(sub, 0.012, +0.028, y_top, y_mark), false, true);
          for (const side of [-1, 1]) {
            const mg = dashedRibbon(sub, 0.016, side * (half * 0.5), y_mark, 0.42, 0.34);
            if (mg) add("#f2efe8", mg, false, true);
          }
        } else {
          for (let i = 1; i < lanes; i++) {
            const offset = -half + i * ((2 * half) / lanes);
            const isCenterTwoWay = !r.oneway && i * 2 === lanes;
            const markColor = isCenterTwoWay ? "#f5b82e" : "#f2efe8";
            const mg = dashedRibbon(sub, 0.018, offset, y_mark, 0.42, 0.34);
            if (mg) add(markColor, mg, false, true);
          }
        }
      }
    }
  });

  // Landmarks
  if (map.landmarks) {
    for (const [li, lm] of map.landmarks.entries()) {
      const k = `lm${li}`;
      if (lm.kind === "mosque") mosque(lm.pt[0], lm.pt[1], k);
      else if (lm.kind === "station") {
        // Line the platform up with the nearest real track, building on one side.
        let near: { d: number; a: XZ; b: XZ } | undefined;
        for (const r of rails) {
          r.pts.slice(1).forEach((b, i) => {
            const d = distToSeg(lm.pt[0], lm.pt[1], r.pts[i][0], r.pts[i][1], b[0], b[1]).dist;
            if (d < 4 && (!near || d < near.d)) near = { d, a: r.pts[i], b };
          });
        }
        if (!near) station(lm.pt[0], lm.pt[1], k);
        else {
          const { a, b } = near;
          const { t } = distToSeg(lm.pt[0], lm.pt[1], a[0], a[1], b[0], b[1]);
          const rot = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
          const [px, pz] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          station(px + 1.5 * Math.sin(rot), pz + 1.5 * Math.cos(rot), k, rot, true);
        }
      }
      else if (lm.kind === "school") school(lm.pt[0], lm.pt[1], k);
      else if (lm.kind === "mall") mall(lm.pt[0], lm.pt[1], k);
      else if (lm.kind === "hospital") hospital(lm.pt[0], lm.pt[1], k);
    }
  }

  map.buildings.forEach(([x, z, w, d, h, kind], i) => {
    if (map.landmarks?.some((lm) => Math.hypot(x - lm.pt[0], z - lm.pt[1]) < 2.5)) return;
    if (kind === 2) return tree(x, z, w, `t${i}`);
    building(x, z, w, d, h, `b${i}`, kind === 1 && rnd(`g${i}`) < 0.35 ? CITY_COLORS.greyRoof : undefined);
  });

  // Indonesia drives on the left: the left lane (+offset) runs forward along the line.
  // Use 3D subdivided points (`pts3d`) so cars smoothly climb up and down flyover ramps!
  const lanes: Lane[] = map.roads
    .map((r, ri) => ({ r, ri }))
    .filter(({ r }) => (r.kind === "major" || r.kind === "minor") && pathLength(r.pts) > 3)
    .flatMap(({ r, ri }) => {
      const o = r.kind === "major" ? 0.3 : 0.2;
      const count = Math.max(1, Math.round(pathLength(r.pts) / (r.kind === "major" ? 3 : 5)));
      const pts3d: [number, number, number][] = roadPts3D[ri].map((p) => [p.x, p.y + ROAD_TOP[r.kind] + 0.11, p.z]);
      return [o, -o].map((offset) => ({
        pts: r.pts,
        pts3d,
        offset,
        dir: (r.oneway || offset > 0 ? 1 : -1) as 1 | -1,
        count,
        speed: 0.05 * (0.85 + rnd(`l${ri}${offset}`) * 0.3),
      }));
    });

  // Query function so RouteLine & overlays can follow the exact 3D road/flyover elevation
  const elevationAt = (px: number, pz: number) => {
    let bestY = 0;
    let bestDist = Infinity;
    for (let j = 0; j < map.roads.length; j++) {
      const rj = map.roads[j];
      if (rj.kind !== "major" && rj.kind !== "minor") continue;
      const pts = roadPts3D[j];
      const maxSearch = ROAD_HALF[rj.kind] + 1.2;
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        if (
          px < Math.min(a.x, b.x) - maxSearch ||
          px > Math.max(a.x, b.x) + maxSearch ||
          pz < Math.min(a.z, b.z) - maxSearch ||
          pz > Math.max(a.z, b.z) + maxSearch
        ) {
          continue;
        }
        const { dist, t } = distToSeg(px, pz, a.x, a.z, b.x, b.z);
        if (dist < maxSearch) {
          const y = a.y + (b.y - a.y) * t;
          // Prefer elevated flyover/ramp when a route passes along the flyover corridor
          if (y > bestY + 0.05 || (Math.abs(y - bestY) <= 0.05 && dist < bestDist)) {
            bestY = y;
            bestDist = dist;
          }
        }
      }
    }
    return bestY;
  };

  const city = { meshes: meshes(), lanes, rail, railLength: rail?.getLength() ?? 0, trainY: 0.08 + 0.31 * 0.4, trainScale: 0.4, elevationAt };
  cache.set(key, city);
  return city;
};
