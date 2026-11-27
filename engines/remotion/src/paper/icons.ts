// Papercut icon library. Each icon is a stack of flat paper pieces in a 100x100 box
// (y grows downward, like SVG). Pieces later in the list sit on top. Pure data, so the
// same icon renders as layered SVG in 2D (PaperIcon) and as extruded paper in 3D (IconMesh).

export type Role = "main" | "accent" | "accent2" | "accent3" | "light" | "paper2" | "dark";

export type Piece =
  | { k: "circle"; cx: number; cy: number; r: number; c: Role }
  | { k: "ellipse"; cx: number; cy: number; rx: number; ry: number; c: Role }
  | { k: "rect"; x: number; y: number; w: number; h: number; r?: number; rot?: number; c: Role }
  | { k: "poly"; pts: [number, number][]; c: Role };

const star = (cx: number, cy: number, R: number, r: number, n: number, rot = -90): [number, number][] =>
  Array.from({ length: n * 2 }, (_, i) => {
    const rad = i % 2 === 0 ? R : r;
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
  });

const lens = (cx: number, cy: number, len: number, wid: number, angle: number): [number, number][] => {
  const pts: [number, number][] = [];
  const a = (angle * Math.PI) / 180;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    pts.push([(t - 0.5) * len, -Math.sin(t * Math.PI) * wid]);
  }
  for (let i = 23; i > 0; i--) {
    const t = i / 24;
    pts.push([(t - 0.5) * len, Math.sin(t * Math.PI) * wid * 0.9]);
  }
  return pts.map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
};

export const ICONS: Record<string, Piece[]> = {
  star: [
    { k: "poly", pts: star(50, 53, 46, 20, 5), c: "main" },
    { k: "circle", cx: 42, cy: 44, r: 5, c: "light" },
  ],
  heart: [
    { k: "circle", cx: 33, cy: 38, r: 21, c: "main" },
    { k: "circle", cx: 67, cy: 38, r: 21, c: "main" },
    { k: "poly", pts: [[13.5, 45], [86.5, 45], [50, 88]], c: "main" },
    { k: "circle", cx: 28, cy: 32, r: 6, c: "light" },
  ],
  check: [
    { k: "circle", cx: 50, cy: 50, r: 44, c: "main" },
    { k: "poly", pts: [[24, 50], [34, 40], [45, 51], [68, 27], [78, 37], [45, 70]], c: "light" },
  ],
  cross: [
    { k: "circle", cx: 50, cy: 50, r: 44, c: "main" },
    { k: "rect", x: 20, y: 43, w: 60, h: 14, r: 4, rot: 45, c: "light" },
    { k: "rect", x: 20, y: 43, w: 60, h: 14, r: 4, rot: -45, c: "light" },
  ],
  bulb: [
    { k: "poly", pts: star(50, 40, 46, 38, 10), c: "light" },
    { k: "circle", cx: 50, cy: 40, r: 27, c: "accent3" },
    { k: "rect", x: 38, y: 62, w: 24, h: 14, r: 3, c: "dark" },
    { k: "rect", x: 41, y: 78, w: 18, h: 7, r: 3, c: "dark" },
    { k: "circle", cx: 41, cy: 31, r: 7, c: "light" },
  ],
  coin: [
    { k: "circle", cx: 50, cy: 50, r: 45, c: "dark" },
    { k: "circle", cx: 50, cy: 48, r: 43, c: "accent3" },
    { k: "circle", cx: 50, cy: 48, r: 32, c: "light" },
    { k: "circle", cx: 50, cy: 48, r: 27, c: "accent3" },
    { k: "poly", pts: star(50, 50, 19, 8, 5), c: "light" },
  ],
  clock: [
    { k: "circle", cx: 50, cy: 50, r: 45, c: "main" },
    { k: "circle", cx: 50, cy: 50, r: 36, c: "light" },
    { k: "rect", x: 46, y: 22, w: 8, h: 32, r: 4, c: "dark" },
    { k: "rect", x: 46, y: 46, w: 26, h: 8, r: 4, c: "dark" },
    { k: "circle", cx: 50, cy: 50, r: 6, c: "accent" },
  ],
  person: [
    { k: "rect", x: 24, y: 52, w: 52, h: 44, r: 22, c: "main" },
    { k: "circle", cx: 50, cy: 30, r: 19, c: "accent3" },
  ],
  team: [
    { k: "rect", x: 4, y: 56, w: 40, h: 38, r: 18, c: "accent2" },
    { k: "circle", cx: 24, cy: 40, r: 14, c: "accent3" },
    { k: "rect", x: 56, y: 56, w: 40, h: 38, r: 18, c: "accent2" },
    { k: "circle", cx: 76, cy: 40, r: 14, c: "accent3" },
    { k: "rect", x: 26, y: 50, w: 48, h: 46, r: 22, c: "main" },
    { k: "circle", cx: 50, cy: 30, r: 17, c: "accent3" },
  ],
  house: [
    { k: "rect", x: 22, y: 44, w: 56, h: 48, c: "light" },
    { k: "poly", pts: [[8, 50], [50, 12], [92, 50]], c: "main" },
    { k: "rect", x: 43, y: 64, w: 15, h: 28, r: 2, c: "accent2" },
    { k: "rect", x: 27, y: 55, w: 12, h: 12, r: 1, c: "accent3" },
    { k: "rect", x: 62, y: 55, w: 12, h: 12, r: 1, c: "accent3" },
  ],
  leaf: [
    { k: "poly", pts: lens(52, 46, 84, 30, -45), c: "main" },
    { k: "rect", x: 18, y: 47, w: 62, h: 5, r: 2, rot: -45, c: "light" },
  ],
  tree: [
    { k: "rect", x: 44, y: 56, w: 12, h: 38, r: 2, c: "dark" },
    { k: "circle", cx: 32, cy: 52, r: 18, c: "accent2" },
    { k: "circle", cx: 68, cy: 52, r: 18, c: "accent2" },
    { k: "circle", cx: 50, cy: 36, r: 27, c: "main" },
  ],
  cloud: [
    { k: "circle", cx: 32, cy: 58, r: 18, c: "light" },
    { k: "circle", cx: 54, cy: 46, r: 24, c: "light" },
    { k: "circle", cx: 74, cy: 60, r: 15, c: "light" },
    { k: "rect", x: 16, y: 58, w: 72, h: 18, r: 9, c: "light" },
  ],
  sun: [
    { k: "poly", pts: star(50, 50, 48, 34, 12), c: "accent3" },
    { k: "circle", cx: 50, cy: 50, r: 30, c: "main" },
    { k: "circle", cx: 41, cy: 41, r: 7, c: "light" },
  ],
  drop: [
    { k: "poly", pts: [[25, 58], [50, 8], [75, 58]], c: "main" },
    { k: "circle", cx: 50, cy: 62, r: 27, c: "main" },
    { k: "circle", cx: 41, cy: 60, r: 7, c: "light" },
  ],
  phone: [
    { k: "rect", x: 26, y: 6, w: 48, h: 88, r: 9, c: "dark" },
    { k: "rect", x: 31, y: 15, w: 38, h: 64, r: 3, c: "main" },
    { k: "circle", cx: 50, cy: 86, r: 3.5, c: "light" },
  ],
  chat: [
    { k: "poly", pts: [[24, 60], [20, 88], [46, 66]], c: "main" },
    { k: "rect", x: 8, y: 14, w: 84, h: 56, r: 16, c: "main" },
    { k: "circle", cx: 32, cy: 42, r: 6, c: "light" },
    { k: "circle", cx: 50, cy: 42, r: 6, c: "light" },
    { k: "circle", cx: 68, cy: 42, r: 6, c: "light" },
  ],
  rocket: [
    { k: "poly", pts: [[42, 74], [50, 96], [58, 74]], c: "accent3" },
    { k: "poly", pts: [[38, 54], [22, 76], [38, 74]], c: "accent" },
    { k: "poly", pts: [[62, 54], [78, 76], [62, 74]], c: "accent" },
    { k: "rect", x: 37, y: 24, w: 26, h: 52, r: 11, c: "light" },
    { k: "poly", pts: [[37, 34], [50, 4], [63, 34]], c: "main" },
    { k: "circle", cx: 50, cy: 44, r: 7, c: "accent2" },
  ],
  bolt: [{ k: "poly", pts: [[58, 4], [22, 56], [46, 56], [38, 96], [78, 40], [54, 40], [66, 4]], c: "accent3" }],
  "chart-up": [
    { k: "rect", x: 12, y: 62, w: 16, h: 30, r: 2, c: "accent2" },
    { k: "rect", x: 36, y: 48, w: 16, h: 44, r: 2, c: "accent2" },
    { k: "rect", x: 60, y: 32, w: 16, h: 60, r: 2, c: "accent2" },
    { k: "rect", x: 8, y: 34, w: 74, h: 8, r: 4, rot: -32, c: "main" },
    { k: "poly", pts: [[64, 10], [92, 6], [86, 34]], c: "main" },
  ],
  "chart-down": [
    { k: "rect", x: 12, y: 32, w: 16, h: 60, r: 2, c: "accent2" },
    { k: "rect", x: 36, y: 48, w: 16, h: 44, r: 2, c: "accent2" },
    { k: "rect", x: 60, y: 62, w: 16, h: 30, r: 2, c: "accent2" },
    { k: "rect", x: 8, y: 40, w: 74, h: 8, r: 4, rot: 32, c: "main" },
    { k: "poly", pts: [[64, 72], [92, 76], [86, 48]], c: "main" },
  ],
  warning: [
    { k: "poly", pts: [[50, 6], [96, 88], [4, 88]], c: "accent3" },
    { k: "rect", x: 45, y: 34, w: 10, h: 30, r: 4, c: "dark" },
    { k: "circle", cx: 50, cy: 75, r: 6, c: "dark" },
  ],
  globe: [
    { k: "circle", cx: 50, cy: 50, r: 45, c: "accent2" },
    { k: "ellipse", cx: 36, cy: 36, rx: 16, ry: 11, c: "main" },
    { k: "ellipse", cx: 64, cy: 64, rx: 18, ry: 13, c: "main" },
    { k: "ellipse", cx: 70, cy: 30, rx: 7, ry: 5, c: "main" },
  ],
  book: [
    { k: "rect", x: 6, y: 24, w: 88, h: 64, r: 6, c: "main" },
    { k: "rect", x: 11, y: 18, w: 39, h: 64, r: 4, c: "light" },
    { k: "rect", x: 50, y: 18, w: 39, h: 64, r: 4, c: "paper2" },
    { k: "rect", x: 18, y: 30, w: 24, h: 4, r: 2, c: "dark" },
    { k: "rect", x: 18, y: 40, w: 20, h: 4, r: 2, c: "dark" },
    { k: "rect", x: 58, y: 30, w: 24, h: 4, r: 2, c: "dark" },
    { k: "rect", x: 58, y: 40, w: 18, h: 4, r: 2, c: "dark" },
  ],
  gift: [
    { k: "rect", x: 16, y: 44, w: 68, h: 48, r: 4, c: "main" },
    { k: "rect", x: 10, y: 30, w: 80, h: 18, r: 4, c: "accent" },
    { k: "rect", x: 44, y: 30, w: 12, h: 62, c: "accent3" },
    { k: "circle", cx: 38, cy: 24, r: 10, c: "accent3" },
    { k: "circle", cx: 62, cy: 24, r: 10, c: "accent3" },
  ],
  target: [
    { k: "circle", cx: 50, cy: 50, r: 45, c: "main" },
    { k: "circle", cx: 50, cy: 50, r: 34, c: "light" },
    { k: "circle", cx: 50, cy: 50, r: 23, c: "main" },
    { k: "circle", cx: 50, cy: 50, r: 12, c: "light" },
    { k: "circle", cx: 50, cy: 50, r: 5, c: "main" },
  ],
  lock: [
    { k: "rect", x: 28, y: 22, w: 10, h: 32, r: 3, c: "dark" },
    { k: "rect", x: 62, y: 22, w: 10, h: 32, r: 3, c: "dark" },
    { k: "rect", x: 28, y: 12, w: 44, h: 12, r: 6, c: "dark" },
    { k: "rect", x: 16, y: 44, w: 68, h: 50, r: 9, c: "accent3" },
    { k: "circle", cx: 50, cy: 64, r: 8, c: "dark" },
    { k: "rect", x: 46, y: 64, w: 8, h: 16, r: 2, c: "dark" },
  ],
  bell: [
    { k: "circle", cx: 50, cy: 12, r: 6, c: "dark" },
    { k: "circle", cx: 50, cy: 86, r: 8, c: "dark" },
    { k: "ellipse", cx: 50, cy: 50, rx: 30, ry: 34, c: "accent3" },
    { k: "rect", x: 12, y: 64, w: 76, h: 16, r: 8, c: "accent3" },
    { k: "circle", cx: 40, cy: 38, r: 6, c: "light" },
  ],
  cart: [
    { k: "rect", x: 4, y: 18, w: 22, h: 8, r: 4, c: "dark" },
    { k: "poly", pts: [[18, 28], [92, 28], [82, 66], [26, 66]], c: "main" },
    { k: "rect", x: 30, y: 38, w: 48, h: 6, r: 3, c: "light" },
    { k: "circle", cx: 34, cy: 80, r: 9, c: "dark" },
    { k: "circle", cx: 74, cy: 80, r: 9, c: "dark" },
  ],
  money: [
    { k: "rect", x: 4, y: 24, w: 92, h: 54, r: 6, c: "accent2" },
    { k: "rect", x: 12, y: 32, w: 76, h: 38, r: 4, c: "light" },
    { k: "circle", cx: 50, cy: 51, r: 13, c: "accent2" },
    { k: "circle", cx: 22, cy: 51, r: 4, c: "accent2" },
    { k: "circle", cx: 78, cy: 51, r: 4, c: "accent2" },
  ],
  bug: [
    { k: "poly", pts: lens(36, 60, 66, 13, 102), c: "light" },
    { k: "poly", pts: lens(64, 60, 66, 13, 78), c: "light" },
    { k: "ellipse", cx: 50, cy: 54, rx: 13, ry: 30, c: "main" },
    { k: "ellipse", cx: 50, cy: 24, rx: 18, ry: 10, c: "main" },
    { k: "circle", cx: 36, cy: 22, r: 6, c: "dark" },
    { k: "circle", cx: 64, cy: 22, r: 6, c: "dark" },
    { k: "rect", x: 47, y: 34, w: 6, h: 44, r: 3, c: "dark" },
  ],
  search: [
    { k: "rect", x: 50, y: 64, w: 42, h: 14, r: 6, rot: 45, c: "dark" },
    { k: "circle", cx: 42, cy: 42, r: 32, c: "dark" },
    { k: "circle", cx: 42, cy: 42, r: 23, c: "light" },
    { k: "circle", cx: 34, cy: 34, r: 6, c: "paper2" },
  ],
  shield: [
    { k: "poly", pts: [[50, 4], [90, 18], [84, 60], [50, 96], [16, 60], [10, 18]], c: "main" },
    { k: "poly", pts: [[28, 50], [37, 41], [46, 50], [66, 30], [75, 39], [46, 68]], c: "light" },
  ],
  trophy: [
    { k: "circle", cx: 22, cy: 30, r: 12, c: "accent3" },
    { k: "circle", cx: 78, cy: 30, r: 12, c: "accent3" },
    { k: "circle", cx: 22, cy: 30, r: 6, c: "light" },
    { k: "circle", cx: 78, cy: 30, r: 6, c: "light" },
    { k: "rect", x: 26, y: 10, w: 48, h: 30, r: 3, c: "accent3" },
    { k: "circle", cx: 50, cy: 40, r: 24, c: "accent3" },
    { k: "rect", x: 44, y: 60, w: 12, h: 18, c: "accent3" },
    { k: "rect", x: 28, y: 76, w: 44, h: 14, r: 3, c: "dark" },
  ],
  calendar: [
    { k: "rect", x: 10, y: 16, w: 80, h: 76, r: 8, c: "light" },
    { k: "rect", x: 10, y: 16, w: 80, h: 22, r: 8, c: "main" },
    { k: "rect", x: 28, y: 8, w: 8, h: 18, r: 4, c: "dark" },
    { k: "rect", x: 64, y: 8, w: 8, h: 18, r: 4, c: "dark" },
    { k: "rect", x: 22, y: 48, w: 14, h: 12, r: 2, c: "paper2" },
    { k: "rect", x: 43, y: 48, w: 14, h: 12, r: 2, c: "accent3" },
    { k: "rect", x: 64, y: 48, w: 14, h: 12, r: 2, c: "paper2" },
    { k: "rect", x: 22, y: 68, w: 14, h: 12, r: 2, c: "paper2" },
    { k: "rect", x: 43, y: 68, w: 14, h: 12, r: 2, c: "paper2" },
  ],
  planet: [
    { k: "ellipse", cx: 50, cy: 54, rx: 48, ry: 12, c: "accent3" },
    { k: "circle", cx: 50, cy: 50, r: 30, c: "main" },
    { k: "rect", x: 22, y: 52, w: 56, h: 8, r: 4, c: "accent3" },
    { k: "circle", cx: 40, cy: 38, r: 6, c: "light" },
  ],
  boat: [
    { k: "poly", pts: [[50, 8], [50, 62], [18, 62]], c: "light" },
    { k: "poly", pts: [[54, 18], [54, 62], [80, 62]], c: "paper2" },
    { k: "poly", pts: [[6, 66], [94, 66], [80, 88], [20, 88]], c: "main" },
  ],
  arrow: [{ k: "poly", pts: [[8, 40], [56, 40], [56, 18], [94, 50], [56, 82], [56, 60], [8, 60]], c: "main" }],
  match: [
    { k: "rect", x: 46, y: 30, w: 8, h: 66, r: 2, rot: 12, c: "paper2" },
    { k: "ellipse", cx: 56, cy: 26, rx: 8, ry: 11, c: "accent" },
  ],
  balloon: [
    { k: "poly", pts: [[30, 62], [36, 76], [64, 76], [70, 62]], c: "dark" },
    { k: "circle", cx: 50, cy: 38, r: 32, c: "main" },
    { k: "poly", pts: [[22, 52], [78, 52], [64, 72], [36, 72]], c: "main" },
    { k: "rect", x: 44, y: 6, w: 12, h: 64, r: 6, c: "accent3" },
    { k: "rect", x: 38, y: 78, w: 24, h: 16, r: 3, c: "paper2" },
  ],
};

export const ICON_NAMES = Object.keys(ICONS);

export type IconColors = Record<Role, string>;
