// Props the AI draws itself for a dark-mystery set: plain SVG shapes whose colors are palette tokens only, so every
// video invents its own objects and every one still looks like the theme. Pure (no React): the schema checks with it.

/** Colors a prop or a built set may use: palette keys, plus `night` (silhouettes, darkest), `cream` (paper),
 *  `white` and `light` (the set's light). `a:b:t` mixes two of them, t = 0..1 toward b. */
export const COLOR_TOKENS = ["bg", "paper", "paper2", "ink", "muted", "accent", "accent2", "accent3", "highlight", "highlightInk", "night", "cream", "white", "light"] as const;
const TOKEN = `(?:${COLOR_TOKENS.join("|")})`;
export const COLOR_EXPR = new RegExp(`^${TOKEN}(?::${TOKEN}:(?:0|1|0?\\.\\d+))?$`);

const TAGS = new Set(["g", "path", "rect", "circle", "ellipse", "polygon", "polyline", "line"]);
const NUMBERS = /^[-+0-9.eE,\s]*$/;
const ATTRS: Record<string, (v: string) => boolean> = {
  d: (v) => /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/.test(v),
  transform: (v) => /^\s*(?:(?:translate|rotate|scale|skewX|skewY|matrix)\([-+0-9.eE,\s]*\)\s*)*$/.test(v),
  fill: (v) => v === "none" || COLOR_EXPR.test(v.replace(/^glow:/, "")),
  stroke: (v) => v === "none" || COLOR_EXPR.test(v),
  "stroke-linecap": (v) => ["butt", "round", "square"].includes(v),
  "stroke-linejoin": (v) => ["miter", "round", "bevel"].includes(v),
  "fill-rule": (v) => ["nonzero", "evenodd"].includes(v),
};
for (const a of ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points", "stroke-width", "opacity", "fill-opacity", "stroke-opacity"])
  ATTRS[a] = (v) => NUMBERS.test(v);

const TAG = /<\s*(\/?)\s*([a-zA-Z][\w-]*)((?:\s+[\w-]+\s*=\s*"[^"]*")*)\s*(\/?)\s*>/g;
const ATTR = /([\w-]+)\s*=\s*"([^"]*)"/g;

/** What is wrong with a prop's markup: only the listed shapes and attributes, double-quoted, colors as tokens. */
export const svgProblems = (markup: string): string[] => {
  const problems = new Set<string>();
  for (const [, , tag, attrs] of markup.matchAll(TAG)) {
    if (!TAGS.has(tag)) problems.add(`<${tag}> is not allowed (use ${[...TAGS].join(", ")})`);
    for (const [, name, value] of attrs.matchAll(ATTR)) {
      const ok = ATTRS[name];
      if (!ok) problems.add(`attribute ${name} is not allowed`);
      else if (!ok(value)) problems.add(`${name}="${value}" is not allowed${name === "fill" || name === "stroke" ? ` (colors are tokens: ${COLOR_TOKENS.join(", ")}, a:b:0.4 mixes, fill "glow:<color>" glows)` : ""}`);
    }
  }
  if (markup.replace(TAG, "").trim()) problems.add("only tags: no text, comments or unquoted attributes");
  return [...problems];
};

/** The markup with token colors resolved, and the glow colors it uses (fill "glow:x" → url(#<glowId(x)>)). */
export const paintSvg = (markup: string, color: (expr: string) => string, glowId: (hex: string) => string) => {
  const glows = new Set<string>();
  const painted = markup.replace(/\b(fill|stroke)\s*=\s*"([^"]*)"/g, (_, attr: string, value: string) => {
    if (value === "none") return `${attr}="none"`;
    if (value.startsWith("glow:")) {
      const hex = color(value.slice(5));
      glows.add(hex);
      return `${attr}="url(#${glowId(hex)})"`;
    }
    return `${attr}="${color(value)}"`;
  });
  return { painted, glows: [...glows] };
};

/** Self-check, run by `pnpm validate`: the guard lets drawings through and keeps scripts and stray colors out. */
export const checkSvgGuard = () => {
  const ok = '<g transform="rotate(-4 50 50)"><rect x="10" y="20" width="80" height="60" rx="4" fill="night"/><circle cx="50" cy="40" r="9" fill="glow:light" opacity="0.8"/><path d="M10,80 L90,80" stroke="paper2:night:0.4" stroke-width="3"/></g>';
  const bad = ['<script>alert(1)</script>', '<rect fill="#ff0000"/>', '<image href="x.png"/>', '<rect onload="x()"/>', "<g>text</g>", '<rect fill="url(#a)"/>', "<rect x=1/>"];
  const fails = [...(svgProblems(ok).length ? ["a valid prop was rejected"] : []), ...bad.filter((b) => !svgProblems(b).length).map((b) => `not rejected: ${b}`)];
  if (fails.length) throw new Error(`svg guard: ${fails.join("; ")}`);
};
