// Style presets. Pure data (no React) so scripts can import it too.

export const FONT_KEYS = [
  "Fredoka",
  "Baloo2",
  "Nunito",
  "ArchivoBlack",
  "SpaceGrotesk",
  "PatrickHand",
  "Caveat",
  "DMSerifDisplay",
  "Bungee",
  "Outfit",
  "PlusJakartaSans",
  "SpecialElite",
] as const;
export type FontKey = (typeof FONT_KEYS)[number];

export const COLOR_KEYS = [
  "bg",
  "paper",
  "paper2",
  "ink",
  "muted",
  "accent",
  "accent2",
  "accent3",
  "highlight",
  "highlightInk",
  "shadow",
] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

export type StylePreset = {
  name: string;
  description: string;
  colors: Record<ColorKey, string>;
  fonts: { display: FontKey; body: FontKey };
  /** Opacity of the full-frame paper grain overlay (0–0.4). */
  grain: number;
  /** Edge roughness of cut paper, in px of displacement (0 = clean cut). */
  roughness: number;
  /** Drop-shadow depth in px for a layer at depth 1. */
  shadowDepth: number;
  /** Frames per drawing: 1 = smooth, 2 = "on twos" (15 fps stop-motion), 3 = 10 fps. */
  step: number;
  /** Stop-motion "boil" jitter amplitude in px (0 = off). */
  boil: number;
  captionUppercase: boolean;
  /** "paper" = caption on a paper card; "outline" = bare white text with a dark outline (clean 3D look);
   *  "word" = like outline but smaller and without the highlight box (pair with captions.maxWords 1). */
  captionStyle?: "paper" | "outline" | "word";
  /** Dark "flashlight" vignette that drifts slowly (0–1 edge darkness). Unset = the soft static vignette. */
  spotlight?: number;
  three: { background: string; ambient: number; key: number; keyColor: string; fog: boolean };
};

export const PRESETS: Record<string, StylePreset> = {
  "kraft-warm": {
    name: "kraft-warm",
    description: "Kraft paper background, cream cards, warm orange/teal/mustard. Friendly, handmade.",
    colors: {
      bg: "#d6b48a",
      paper: "#f6eddc",
      paper2: "#e8cfa6",
      ink: "#3a2a1f",
      muted: "#8b6a4f",
      accent: "#d65a2e",
      accent2: "#2f6f62",
      accent3: "#eaa93c",
      highlight: "#eaa93c",
      highlightInk: "#3a2a1f",
      shadow: "rgba(58, 34, 14, 0.38)",
    },
    fonts: { display: "Fredoka", body: "Nunito" },
    grain: 0.16,
    roughness: 3,
    shadowDepth: 10,
    step: 2,
    boil: 0.6,
    captionUppercase: false,
    three: { background: "#d6b48a", ambient: 0.75, key: 2.2, keyColor: "#fff2dc", fog: false },
  },
  "pastel-kids": {
    name: "pastel-kids",
    description: "Soft mint background, pink/green/yellow paper. Playful, for kids and light topics.",
    colors: {
      bg: "#bfe5df",
      paper: "#fffaf0",
      paper2: "#ffd9e2",
      ink: "#2c3a5c",
      muted: "#6f7fa6",
      accent: "#ff7b93",
      accent2: "#5fc19c",
      accent3: "#ffd166",
      highlight: "#ffd166",
      highlightInk: "#2c3a5c",
      shadow: "rgba(44, 58, 92, 0.25)",
    },
    fonts: { display: "Baloo2", body: "Nunito" },
    grain: 0.12,
    roughness: 2.5,
    shadowDepth: 9,
    step: 2,
    boil: 0.8,
    captionUppercase: false,
    three: { background: "#bfe5df", ambient: 0.9, key: 1.9, keyColor: "#ffffff", fog: false },
  },
  "bold-editorial": {
    name: "bold-editorial",
    description: "Cream and black with a hard red accent. High contrast, news/finance/tech explainers.",
    colors: {
      bg: "#efe6d8",
      paper: "#fffdf7",
      paper2: "#e3d6c3",
      ink: "#151515",
      muted: "#6b6258",
      accent: "#e1301f",
      accent2: "#151515",
      accent3: "#f2b632",
      highlight: "#e1301f",
      highlightInk: "#fffdf7",
      shadow: "rgba(0, 0, 0, 0.32)",
    },
    fonts: { display: "ArchivoBlack", body: "SpaceGrotesk" },
    grain: 0.14,
    roughness: 1.5,
    shadowDepth: 8,
    step: 2,
    boil: 0.3,
    captionUppercase: true,
    three: { background: "#efe6d8", ambient: 0.8, key: 2.1, keyColor: "#ffffff", fog: false },
  },
  "night-diorama": {
    name: "night-diorama",
    description: "Deep navy layers with warm lamp light. Moody storytelling, works best with 3D scenes.",
    colors: {
      bg: "#1c2240",
      paper: "#2c3563",
      paper2: "#3e4b86",
      ink: "#f7efdf",
      muted: "#a9b1d8",
      accent: "#ffb347",
      accent2: "#6fd0c4",
      accent3: "#ff7092",
      highlight: "#ffb347",
      highlightInk: "#1c2240",
      shadow: "rgba(5, 8, 25, 0.55)",
    },
    fonts: { display: "Fredoka", body: "Outfit" },
    grain: 0.1,
    roughness: 2.5,
    shadowDepth: 14,
    step: 2,
    boil: 0.5,
    captionUppercase: false,
    three: { background: "#1c2240", ambient: 0.45, key: 2.6, keyColor: "#ffd9a0", fog: true },
  },
  "mini-city": {
    name: "mini-city",
    description: "Low-poly miniature city in 3D: cream ground, orange roofs, tilt-shift blur, smooth camera, yellow highlight labels.",
    colors: {
      bg: "#eee2c9",
      paper: "#ffffff",
      paper2: "#d9d3c7",
      ink: "#1c2235",
      muted: "#5d6474",
      accent: "#e0632c",
      accent2: "#6aa548",
      accent3: "#f7c43b",
      highlight: "#f7c43b",
      highlightInk: "#1c2235",
      shadow: "rgba(28, 34, 53, 0.25)",
    },
    fonts: { display: "PlusJakartaSans", body: "PlusJakartaSans" },
    grain: 0.03,
    roughness: 0,
    shadowDepth: 4,
    step: 1,
    boil: 0,
    captionUppercase: false,
    captionStyle: "outline",
    // fog stays off: city-3d sets its own fog scaled to the camera distance
    three: { background: "#e2d1b1", ambient: 0.85, key: 2.2, keyColor: "#fff3df", fog: false },
  },
  "geo-map": {
    name: "geo-map",
    description: "Satellite map explainer: Blue Marble basemap, countries filled with their flags, round flag pins, smooth camera flights, outlined captions.",
    colors: {
      bg: "#0d2b4e",
      paper: "#ffffff",
      paper2: "#dfe7ef",
      ink: "#0f1c2e",
      muted: "#4d5b6e",
      accent: "#e63946",
      accent2: "#1f8bd6",
      accent3: "#ffd23f",
      highlight: "#ffd23f",
      highlightInk: "#0f1c2e",
      shadow: "rgba(0, 0, 0, 0.35)",
    },
    fonts: { display: "PlusJakartaSans", body: "PlusJakartaSans" },
    grain: 0,
    roughness: 0,
    shadowDepth: 4,
    step: 1,
    boil: 0,
    captionUppercase: false,
    captionStyle: "word",
    three: { background: "#0d2b4e", ambient: 0.8, key: 2, keyColor: "#ffffff", fog: false },
  },
  "dark-mystery": {
    name: "dark-mystery",
    description: "Flat 2D vector explainer at night: ink-navy background, clean shapes, amber clue highlights, a drifting flashlight vignette.",
    colors: {
      bg: "#12142a",
      paper: "#23274a",
      paper2: "#31375f",
      ink: "#eef0ff",
      muted: "#8f95c2",
      accent: "#e5484d",
      accent2: "#35c4b0",
      accent3: "#f5b83d",
      highlight: "#f5b83d",
      highlightInk: "#12142a",
      shadow: "rgba(0, 0, 0, 0.5)",
    },
    fonts: { display: "Outfit", body: "Nunito" },
    grain: 0.07,
    roughness: 0,
    shadowDepth: 5,
    step: 1,
    boil: 0,
    captionUppercase: false,
    captionStyle: "outline",
    spotlight: 0.62,
    three: { background: "#12142a", ambient: 0.4, key: 2.4, keyColor: "#ffd9a0", fog: true },
  },
  "vox-detective": {
    name: "vox-detective",
    description: "Editorial investigation collage: newsprint, black ink, red evidence string, yellow highlighter, serif + typewriter.",
    colors: {
      bg: "#e6dfd0",
      paper: "#f8f4ea",
      paper2: "#d8c9a8",
      ink: "#141414",
      muted: "#5e574d",
      accent: "#c8211b",
      accent2: "#1f3a5f",
      accent3: "#f2c230",
      highlight: "#f2c230",
      highlightInk: "#141414",
      shadow: "rgba(0, 0, 0, 0.38)",
    },
    fonts: { display: "DMSerifDisplay", body: "SpecialElite" },
    grain: 0.22,
    roughness: 2,
    shadowDepth: 9,
    step: 2,
    boil: 0.4,
    captionUppercase: false,
    spotlight: 0.3,
    three: { background: "#e6dfd0", ambient: 0.7, key: 2.2, keyColor: "#fff4e0", fog: false },
  },
};

export type StyleOverrides = {
  colors?: Partial<Record<ColorKey, string>>;
  fonts?: Partial<StylePreset["fonts"]>;
  grain?: number;
  roughness?: number;
  shadowDepth?: number;
  step?: number;
  boil?: number;
  captionUppercase?: boolean;
  captionStyle?: StylePreset["captionStyle"];
  spotlight?: number;
  three?: Partial<StylePreset["three"]>;
};

export const resolveStyle = (name: string, overrides: StyleOverrides = {}): StylePreset => {
  const base = PRESETS[name];
  if (!base) {
    throw new Error(`Unknown style preset "${name}". Available: ${Object.keys(PRESETS).join(", ")}`);
  }
  return {
    ...base,
    ...overrides,
    colors: { ...base.colors, ...overrides.colors },
    fonts: { ...base.fonts, ...overrides.fonts },
    three: { ...base.three, ...overrides.three },
  };
};

/** A color prop may be a palette key ("accent") or any CSS color ("#ff0000"). */
export const resolveColor = (style: StylePreset, c: string | undefined, fallback: ColorKey): string => {
  if (!c) return style.colors[fallback];
  if ((COLOR_KEYS as readonly string[]).includes(c)) return style.colors[c as ColorKey];
  return c;
};

export const luminance = (hex: string): number | null => {
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Readable text color (ink or paper) on top of `bg`. */
export const textOn = (style: StylePreset, bg: string): string => {
  const l = luminance(bg);
  const inkL = luminance(style.colors.ink) ?? 0;
  const paperL = luminance(style.colors.paper) ?? 1;
  if (l === null) return style.colors.ink;
  return Math.abs(l - inkL) >= Math.abs(l - paperL) ? style.colors.ink : style.colors.paper;
};

/** True when the style's paper is dark (e.g. night-diorama). */
export const isDarkPaper = (style: StylePreset) => (luminance(style.colors.paper) ?? 1) < 0.4;
