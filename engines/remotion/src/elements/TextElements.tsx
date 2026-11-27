import React from "react";
import { interpolate } from "remotion";
import { tilt, usePop, useStyle } from "../lib/context";
import { Paper, PaperIcon, TornStrip } from "../paper/Paper";
import { fitFont, useType } from "../paper/text";
import { resolveColor, textOn } from "../styles/presets";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

const TITLE_SIZE = { s: 64, m: 84, l: 108, xl: 136 };
const BODY_SIZE = { s: 44, m: 54, l: 64, xl: 76 };

const ink = (bg: string, s: ReturnType<typeof useStyle>) => textOn(s, bg);

/** Words that pop in one after another. */
const PopWords: React.FC<{ text: string; t: number; every?: number; style?: React.CSSProperties }> = ({ text, t, every = 2, style }) => {
  const pop = usePop();
  return (
    <>
      {text.split(/\s+/).map((w, i) => {
        const k = pop(t - i * every, { damping: 12 });
        return (
          <span
            key={i}
            style={{ display: "inline-block", marginRight: "0.25em", transform: `translateY(${(1 - k) * 30}px) scale(${0.6 + 0.4 * k})`, opacity: Math.min(1, k * 2), ...style }}
          >
            {w}
          </span>
        );
      })}
    </>
  );
};

export const TitleCard: React.FC<ElementComponentProps<ElementProps<"title-card">>> = ({ p, t, box, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const k = pop(t, { damping: 9 });
  const bg = resolveColor(s, p.color, "paper");
  const fs = fitFont(p.title, TITLE_SIZE[p.size], box.w * 0.82);
  const rot = tilt(seed, 2.2);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ transform: `translateY(${(1 - k) * -320}px) rotate(${rot * (1 + (1 - k) * 4)}deg)`, opacity: Math.min(1, k * 3) }}>
        {p.kicker && (
          <TornStrip
            width={Math.min(box.w * 0.7, 60 + p.kicker.length * 26)}
            height={74}
            color={s.colors.accent3}
            seed={`${seed}-k`}
            style={{ margin: "0 auto -26px", transform: `rotate(${-rot - 2}deg)`, zIndex: 2 }}
          >
            <span style={{ fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: 40, color: s.colors.ink, letterSpacing: 1 }}>{p.kicker}</span>
          </TornStrip>
        )}
        <Paper color={bg} depth={1.2} style={{ width: box.w * 0.92, padding: "64px 48px 56px", boxSizing: "border-box" }}>
          <div style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: fs, lineHeight: 1.08, color: ink(bg, s), textAlign: "center" }}>
            <PopWords text={p.title} t={t - 4} />
          </div>
          {p.subtitle && (
            <div
              style={{
                fontFamily: type.body,
                fontWeight: type.bodyWeight,
                fontSize: BODY_SIZE[p.size] * 0.8,
                color: s.colors.muted,
                textAlign: "center",
                marginTop: 22,
                opacity: interpolate(t, [10, 16], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
              }}
            >
              {p.subtitle}
            </div>
          )}
        </Paper>
      </div>
    </div>
  );
};

export const TextBlock: React.FC<ElementComponentProps<ElementProps<"text-block">>> = ({ p, t, box, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const k = pop(t);
  const bg = resolveColor(s, p.color, "paper");
  const emph = p.emphasis.map((e) => e.toLowerCase());
  const words = p.text.split(/\s+/);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Paper
        color={bg}
        style={{
          width: box.w * 0.9,
          padding: "48px 52px",
          boxSizing: "border-box",
          transform: `scale(${0.7 + 0.3 * k}) rotate(${tilt(seed, 1.8)}deg)`,
          opacity: Math.min(1, k * 2),
        }}
      >
        <div style={{ fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: BODY_SIZE[p.size], lineHeight: 1.3, color: ink(bg, s), textAlign: p.align }}>
          {words.map((w, i) => {
            const isEm = emph.some((e) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").startsWith(e.toLowerCase()));
            const mark = interpolate(t, [8 + i, 16 + i], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
            return (
              <span key={i} style={{ position: "relative", display: "inline-block", marginRight: "0.28em" }}>
                {isEm && (
                  <span
                    style={{
                      position: "absolute",
                      left: -6,
                      bottom: "0.02em",
                      height: "0.36em",
                      width: `calc(${mark}% + 12px)`,
                      background: s.colors.highlight,
                      opacity: 0.85,
                      transform: `rotate(${tilt(`${seed}-${i}`, 1.5)}deg)`,
                      borderRadius: 4,
                    }}
                  />
                )}
                <span style={{ position: "relative", fontFamily: isEm ? type.display : undefined, fontWeight: isEm ? type.displayWeight : undefined }}>{w}</span>
              </span>
            );
          })}
        </div>
      </Paper>
    </div>
  );
};

export const Quote: React.FC<ElementComponentProps<ElementProps<"quote">>> = ({ p, t, box, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const k = pop(t);
  const bg = resolveColor(s, p.color, "paper");
  const fs = p.text.length > 90 ? 50 : p.text.length > 50 ? 58 : 68;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Paper color={bg} depth={1.1} style={{ width: box.w * 0.9, padding: "120px 56px 56px", boxSizing: "border-box", transform: `scale(${0.75 + 0.25 * k}) rotate(${tilt(seed, 2)}deg)`, opacity: Math.min(1, k * 2) }}>
        <div style={{ position: "absolute", top: -96, left: 30, fontFamily: type.display, fontSize: 220, lineHeight: 1, color: s.colors.accent, transform: `scale(${pop(t - 3)})` }}>“</div>
        <div style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: fs, lineHeight: 1.18, color: ink(bg, s) }}>
          <PopWords text={p.text} t={t - 6} every={1} />
        </div>
        {p.author && (
          <div style={{ marginTop: 28, fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: 40, color: s.colors.muted, opacity: interpolate(t, [20, 28], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>
            — {p.author}
          </div>
        )}
      </Paper>
    </div>
  );
};

export const CtaEnd: React.FC<ElementComponentProps<ElementProps<"cta-end">>> = ({ p, t, box, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const k = pop(t, { damping: 8 });
  const pulse = 1 + Math.max(0, Math.sin((t / 30) * Math.PI * 2)) * 0.04;
  const ring = t > 12 ? Math.sin(t * 0.9) * 14 * Math.exp(-((t - 12) % 45) / 14) : 0;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 36 }}>
      <Paper
        color={s.colors.accent}
        depth={1.4}
        radius={70}
        style={{ padding: "34px 64px 34px 40px", transform: `scale(${k * pulse}) rotate(${tilt(seed, 2)}deg)`, display: "flex" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
          <div style={{ transform: `rotate(${ring}deg)`, transformOrigin: "50% 10%" }}>
            <PaperIcon name={p.icon} size={110} color="paper" />
          </div>
          <span style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: fitFont(p.text, 76, box.w * 0.62), color: s.colors.paper, lineHeight: 1.05 }}>{p.text}</span>
        </div>
      </Paper>
      {p.sub && (
        <div style={{ fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: 44, color: s.colors.ink, opacity: interpolate(t, [10, 18], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), textAlign: "center", maxWidth: box.w * 0.85 }}>
          {p.sub}
        </div>
      )}
    </div>
  );
};

export { PopWords };
