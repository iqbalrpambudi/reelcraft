// Paper material helpers and icon → extruded-paper geometry for three.js.
import * as THREE from "three";
import { random } from "remotion";
import type { Piece } from "../paper/icons";

let paperTex: THREE.CanvasTexture | null = null;

/** Seeded fibre texture (white-ish), multiplied with each material's color. */
export const getPaperTexture = () => {
  if (paperTex) return paperTex;
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f4f4f4";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const v = 205 + Math.floor(random(`pt-v${i}`) * 50);
    ctx.fillStyle = `rgba(${v},${v},${v},${0.25 + random(`pt-a${i}`) * 0.35})`;
    ctx.fillRect(random(`pt-x${i}`) * size, random(`pt-y${i}`) * size, 1 + random(`pt-w${i}`) * 2, 1 + random(`pt-h${i}`) * 2);
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < 700; i++) {
    const x = random(`pf-x${i}`) * size;
    const y = random(`pf-y${i}`) * size;
    const a = random(`pf-a${i}`) * Math.PI * 2;
    const l = 4 + random(`pf-l${i}`) * 16;
    ctx.strokeStyle = `rgba(255,255,255,${0.35 + random(`pf-o${i}`) * 0.4})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  paperTex = new THREE.CanvasTexture(canvas);
  paperTex.wrapS = paperTex.wrapT = THREE.RepeatWrapping;
  paperTex.repeat.set(1.5, 1.5);
  paperTex.colorSpace = THREE.SRGBColorSpace;
  return paperTex;
};

const materialCache = new Map<string, THREE.MeshStandardMaterial>();
export const paperMaterial = (color: string) => {
  let m = materialCache.get(color);
  if (!m) {
    const tex = getPaperTexture();
    m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), map: tex, bumpMap: tex, bumpScale: 0.6, roughness: 0.95, metalness: 0 });
    materialCache.set(color, m);
  }
  return m;
};

/** Extrude settings for a sheet of card stock. */
export const SHEET: THREE.ExtrudeGeometryOptions = {
  depth: 0.05,
  bevelEnabled: true,
  bevelThickness: 0.01,
  bevelSize: 0.008,
  bevelSegments: 2,
  curveSegments: 24,
};

const ring = (cx: number, cy: number, rx: number, ry: number, n = 48): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });

const roundedRect = (x: number, y: number, w: number, h: number, r: number): [number, number][] => {
  r = Math.min(r, w / 2, h / 2);
  if (r <= 0.01) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const pts: [number, number][] = [];
  const corner = (cx: number, cy: number, start: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = start + (i / 6) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  corner(x + w - r, y + r, -Math.PI / 2);
  corner(x + w - r, y + h - r, 0);
  corner(x + r, y + h - r, Math.PI / 2);
  corner(x + r, y + r, Math.PI);
  return pts;
};

/** Outline of an icon piece, in icon space (100x100, y down). */
export const piecePoints = (p: Piece): [number, number][] => {
  switch (p.k) {
    case "circle":
      return ring(p.cx, p.cy, p.r, p.r);
    case "ellipse":
      return ring(p.cx, p.cy, p.rx, p.ry);
    case "poly":
      return p.pts;
    case "rect": {
      const pts = roundedRect(p.x, p.y, p.w, p.h, p.r ?? 0);
      if (!p.rot) return pts;
      const a = (p.rot * Math.PI) / 180;
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;
      return pts.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);
    }
  }
};

/** Icon-space points → THREE.Shape centred on 0, 1 unit = `unit` world units, y up. */
export const shapeFromPoints = (pts: [number, number][], unit: number) => {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => {
    const X = (x - 50) * unit;
    const Y = (50 - y) * unit;
    if (i === 0) s.moveTo(X, Y);
    else s.lineTo(X, Y);
  });
  s.closePath();
  return s;
};

/** A torn-paper hill/wave silhouette spanning `width`, top edge at y = top. */
export const hillShape = (width: number, top: number, amp: number, waves: number, seed: string, bottom = -10) => {
  const s = new THREE.Shape();
  const phase = random(`${seed}-ph`) * Math.PI * 2;
  s.moveTo(-width / 2, bottom);
  const n = 90;
  for (let i = 0; i <= n; i++) {
    const x = -width / 2 + (i / n) * width;
    const y = top + Math.sin((i / n) * Math.PI * waves + phase) * amp + (random(`${seed}-${i}`) - 0.5) * 0.04;
    s.lineTo(x, y);
  }
  s.lineTo(width / 2, bottom);
  s.closePath();
  return s;
};

/** Simple skyline: rectangles of random height, merged into one outline. Also returns each building's rect. */
export const skyline = (width: number, base: number, minH: number, maxH: number, seed: string) => {
  const s = new THREE.Shape();
  const buildings: { x: number; w: number; top: number }[] = [];
  s.moveTo(-width / 2, base - 10);
  let x = -width / 2;
  let i = 0;
  while (x < width / 2) {
    const w = 0.45 + random(`${seed}-w${i}`) * 0.5;
    const h = minH + random(`${seed}-h${i}`) * (maxH - minH);
    s.lineTo(x, base + h);
    s.lineTo(Math.min(width / 2, x + w), base + h);
    buildings.push({ x, w, top: base + h });
    x += w;
    i++;
  }
  s.lineTo(width / 2, base - 10);
  s.closePath();
  return { shape: s, buildings };
};

export const shade = (a: string, b: string, t: number) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
