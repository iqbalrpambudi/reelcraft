import React from "react";
import { random } from "remotion";
import { useStyle } from "../lib/context";
import { isDarkPaper, resolveColor, type ColorKey } from "../styles/presets";
import { ICONS, type IconColors, type Piece, type Role } from "./icons";
import { paperFilter } from "./PaperDefs";

/** A cut-out sheet of paper: rough edge, grain, layered shadow. */
export const Paper: React.FC<{
  color?: string;
  fallback?: ColorKey;
  depth?: number;
  radius?: number;
  rough?: boolean;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({ color, fallback = "paper", depth = 1, radius = 6, rough = true, style, children }) => {
  const s = useStyle();
  return (
    <div style={{ position: "relative", ...style }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: resolveColor(s, color, fallback),
          borderRadius: radius,
          filter: paperFilter(s.colors.shadow, s.shadowDepth, depth, rough && s.roughness > 0),
        }}
      />
      <div style={{ position: "relative", width: "100%", height: "100%" }}>{children}</div>
    </div>
  );
};

/** Palette colors for icon roles; `main` can be overridden per element. */
export const useIconColors = (main?: string): IconColors => {
  const s = useStyle();
  const dark = isDarkPaper(s);
  return {
    main: resolveColor(s, main, "accent"),
    accent: s.colors.accent,
    accent2: s.colors.accent2,
    accent3: s.colors.accent3,
    // On dark presets paper is dark and ink is light, so swap them for icon highlights/outlines.
    light: dark ? s.colors.ink : s.colors.paper,
    paper2: dark ? s.colors.muted : s.colors.paper2,
    dark: dark ? s.colors.bg : s.colors.ink,
  };
};

const pieceEl = (p: Piece, fill: string, key: number) => {
  switch (p.k) {
    case "circle":
      return <circle key={key} cx={p.cx} cy={p.cy} r={p.r} fill={fill} />;
    case "ellipse":
      return <ellipse key={key} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} fill={fill} />;
    case "rect":
      return (
        <rect
          key={key}
          x={p.x}
          y={p.y}
          width={p.w}
          height={p.h}
          rx={p.r ?? 0}
          fill={fill}
          transform={p.rot ? `rotate(${p.rot} ${p.x + p.w / 2} ${p.y + p.h / 2})` : undefined}
        />
      );
    case "poly":
      return <polygon key={key} points={p.pts.map((q) => q.join(",")).join(" ")} fill={fill} />;
  }
};

/**
 * Layered paper icon. `reveal` (0→1) assembles the pieces one by one, like
 * laying cut paper down; leave at 1 for a static icon.
 */
export const PaperIcon: React.FC<{ name: string; size: number; color?: string; reveal?: number; depth?: number }> = ({
  name,
  size,
  color,
  reveal = 1,
  depth = 1,
}) => {
  const s = useStyle();
  const colors = useIconColors(color);
  const pieces = ICONS[name] ?? ICONS.star;
  const n = pieces.length;
  return (
    <svg
      width={size}
      height={size}
      viewBox="-6 -6 112 112"
      style={{ overflow: "visible", filter: paperFilter(s.colors.shadow, s.shadowDepth * 0.8, depth, false) }}
    >
      {pieces.map((p, i) => {
        const local = Math.max(0, Math.min(1, reveal * n - i * 0.6));
        if (local <= 0) return null;
        const sc = 0.6 + 0.4 * Math.min(1, local * 1.4);
        const cx = 50;
        const cy = 50;
        return (
          <g key={i} filter="url(#pc-icon)" opacity={Math.min(1, local * 3)} transform={`translate(${cx} ${cy}) scale(${sc}) translate(${-cx} ${-cy})`}>
            {pieceEl(p, colors[p.c as Role], i)}
          </g>
        );
      })}
    </svg>
  );
};

/** Jagged edge path for torn strips. Coordinates in px. */
export const tornRectPath = (w: number, h: number, seed: string, jag = 6, edges = { top: true, bottom: true, left: false, right: false }) => {
  const step = 14;
  const pts: string[] = [];
  const j = (k: string) => (random(`${seed}-${k}`) - 0.5) * 2 * jag;
  // top: left → right
  for (let x = 0; x <= w; x += step) pts.push(`${x},${edges.top ? Math.abs(j(`t${x}`)) : 0}`);
  // right: top → bottom
  for (let y = step; y <= h; y += step) pts.push(`${edges.right ? w - Math.abs(j(`r${y}`)) : w},${y}`);
  // bottom: right → left
  for (let x = w; x >= 0; x -= step) pts.push(`${x},${edges.bottom ? h - Math.abs(j(`b${x}`)) : h}`);
  // left: bottom → top
  for (let y = h - step; y > 0; y -= step) pts.push(`${edges.left ? Math.abs(j(`l${y}`)) : 0},${y}`);
  return `M${pts.join(" L")} Z`;
};

/** A strip of torn paper (tape label, caption backing, banner). */
export const TornStrip: React.FC<{
  width: number;
  height: number;
  color: string;
  seed: string;
  jag?: number;
  depth?: number;
  edges?: { top: boolean; bottom: boolean; left: boolean; right: boolean };
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({ width, height, color, seed, jag = 5, depth = 0.6, edges, style, children }) => {
  const s = useStyle();
  return (
    <div style={{ position: "relative", width, height, ...style }}>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0, overflow: "visible", filter: paperFilter(s.colors.shadow, s.shadowDepth, depth, false) }}>
        <path d={tornRectPath(width, height, seed, jag, edges)} fill={color} filter="url(#pc-paper)" />
      </svg>
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {children}
      </div>
    </div>
  );
};
