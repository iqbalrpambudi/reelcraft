import React from "react";
import { interpolate } from "remotion";
import { tilt, usePop, useStyle } from "../lib/context";
import { Paper, PaperIcon, TornStrip } from "../paper/Paper";
import { paperFilter } from "../paper/PaperDefs";
import { fitFont, useType } from "../paper/text";
import type { TimeRef } from "../schema/storyboard";
import { useItemTimes } from "./IconElements";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

/** Card centres (fractions of the slot) per card count: a zigzag so the string crosses the board. */
const LAYOUTS: Record<number, [number, number][]> = {
  2: [[0.3, 0.2], [0.7, 0.72]],
  3: [[0.28, 0.2], [0.72, 0.46], [0.32, 0.78]],
  4: [[0.27, 0.18], [0.73, 0.3], [0.3, 0.64], [0.72, 0.8]],
  5: [[0.26, 0.15], [0.74, 0.25], [0.5, 0.5], [0.26, 0.8], [0.74, 0.84]],
};
const DRAW = 8; // frames for a string to stretch to the next pin

type Item = ElementProps<"evidence-board">["items"][number];

const Card: React.FC<{ item: Item; w: number; seed: string }> = ({ item, w, seed }) => {
  const s = useStyle();
  const type = useType();
  if (item.kind === "photo") {
    return (
      <Paper color="#ffffff" depth={1.1} radius={2} style={{ width: w, padding: "22px 22px 18px", boxSizing: "border-box" }}>
        <div style={{ height: w * 0.62, background: s.colors.paper2, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <PaperIcon name={item.icon ?? "search"} size={w * 0.48} depth={0.6} />
        </div>
        <div style={{ fontFamily: type.body, fontSize: fitFont(item.text, 38, w - 44), color: s.colors.ink, textAlign: "center", marginTop: 14, lineHeight: 1.15 }}>
          {item.text}
        </div>
      </Paper>
    );
  }
  if (item.kind === "clipping") {
    return (
      <TornStrip width={w} height={w * 0.66} color={s.colors.paper} seed={seed} jag={7} depth={1} edges={{ top: true, bottom: true, left: true, right: true }}>
        <div style={{ width: w - 56, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: fitFont(item.text, 48, w - 56, 0.5), lineHeight: 1.05, color: s.colors.ink }}>
            {item.text}
          </div>
          {[0.95, 0.8, 0.9].map((k, i) => (
            <div key={i} style={{ height: 7, width: `${k * 100}%`, background: s.colors.muted, opacity: 0.35 }} />
          ))}
        </div>
      </TornStrip>
    );
  }
  return (
    <Paper color="paper" depth={1} radius={3} style={{ width: w, padding: "40px 30px 30px", boxSizing: "border-box" }}>
      {item.icon && (
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}>
          <PaperIcon name={item.icon} size={w * 0.34} depth={0.6} />
        </div>
      )}
      <div style={{ fontFamily: type.body, fontSize: fitFont(item.text, 42, w - 60), color: s.colors.ink, textAlign: "center", lineHeight: 1.2 }}>{item.text}</div>
    </Paper>
  );
};

export const EvidenceBoard: React.FC<ElementComponentProps<ElementProps<"evidence-board">>> = ({ p, t, box, el, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const n = p.items.length;
  // the stamp is item n: synced with stampAt, else one stagger after the last card
  const refs = p.itemsAt || p.stampAt ? ([...Array.from({ length: n }, (_, i) => p.itemsAt?.[i]), p.stampAt] as TimeRef[]) : undefined;
  const times = useItemTimes(n + 1, p.stagger, refs, el.enterFrame);
  const cardW = box.w * 0.4;
  const pins = LAYOUTS[n].map(([x, y]) => [x * box.w, y * box.h - cardW * 0.3] as const);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      {p.items.map((item, i) => {
        const k = pop(t - times[i], { damping: 11 });
        if (k <= 0) return null;
        const [x, y] = LAYOUTS[n][i];
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x * box.w - cardW / 2,
              top: y * box.h - cardW * 0.36,
              width: cardW,
              transform: `scale(${1.35 - 0.35 * k}) rotate(${tilt(`${seed}-${i}`, 5)}deg)`,
              opacity: Math.min(1, k * 2.5),
            }}
          >
            <Card item={item} w={cardW} seed={`${seed}-${i}`} />
          </div>
        );
      })}

      {/* red string pin to pin, drawn over the cards, sagging a little */}
      <svg width={box.w} height={box.h} style={{ position: "absolute", inset: 0, overflow: "visible", filter: paperFilter(s.colors.shadow, s.shadowDepth, 0.5, false) }}>
        {pins.slice(1).map(([x1, y1], i) => {
          const [x0, y0] = pins[i];
          const d = interpolate(t - times[i + 1], [0, DRAW], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          if (d <= 0) return null;
          const len = Math.hypot(x1 - x0, y1 - y0);
          const path = `M${x0},${y0} Q${(x0 + x1) / 2},${(y0 + y1) / 2 + len * 0.08} ${x1},${y1}`;
          return <path key={i} d={path} stroke={s.colors.accent} strokeWidth={6} fill="none" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - d} />;
        })}
        {pins.map(([x, y], i) =>
          t >= times[i] + 2 ? ( // after the card has landed
            <g key={i}>
              <circle cx={x} cy={y} r={17} fill={s.colors.accent} />
              <circle cx={x - 5} cy={y - 5} r={5} fill="#ffffff" opacity={0.55} />
            </g>
          ) : null,
        )}
      </svg>

      {p.stamp && t >= times[n] && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: `translate(-50%, -50%) rotate(-12deg) scale(${2.2 - 1.2 * pop(t - times[n], { damping: 14, stiffness: 260 })})`,
            border: `10px solid ${s.colors.accent}`,
            borderRadius: 14,
            padding: "10px 34px",
            fontFamily: type.display,
            fontWeight: type.displayWeight,
            fontSize: Math.min(110, (box.w * 0.7) / (p.stamp.length * 0.6)), // one line, so fit the whole stamp
            letterSpacing: 4,
            color: s.colors.accent,
            background: "rgba(255,255,255,0.12)",
            whiteSpace: "nowrap",
            opacity: 0.92,
          }}
        >
          {p.stamp}
        </div>
      )}
    </div>
  );
};
