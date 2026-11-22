import React from "react";
import { interpolate } from "remotion";
import { tilt, usePop, useStyle } from "../lib/context";
import { mix } from "../mystery/places";
import { PaperIcon } from "../paper/Paper";
import { fitFont, useType } from "../paper/text";
import { fontFamily } from "../styles/fonts";
import { useItemTimes } from "./IconElements";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

type P = ElementProps<"clue">;
const CARD = "#e9e1c9";
const INK_TEXT = "#2a2320";
const SHADOW = "drop-shadow(0 18px 22px rgba(0,0,0,0.55))";

/** `[[secret]]` parts of the text, so a redacted clue knows what to cover. */
const parts = (text: string) => text.split(/(\[\[[^\]]+\]\])/).filter(Boolean).map((x) => (x.startsWith("[[") ? { secret: true, text: x.slice(2, -2) } : { secret: false, text: x }));

const Label: React.FC<{ text: string; color: string }> = ({ text, color }) => (
  <div style={{ fontFamily: fontFamily("Caveat"), fontWeight: 700, fontSize: 44, color, lineHeight: 1, marginBottom: 12 }}>{text}</div>
);

export const Clue: React.FC<ElementComponentProps<P>> = ({ p, t, box, el, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const [reveal] = useItemTimes(1, 0.6, p.revealAt ? [p.revealAt] : undefined, el.enterFrame);
  const k = pop(t, { damping: 13 });
  const r = tilt(seed, 4);
  const card = mix(CARD, s.colors.bg, 0.1);
  const typewriter = fontFamily("SpecialElite");
  const plain = p.text.replace(/\[\[|\]\]/g, "");
  const typed = p.type ? plain.slice(0, Math.max(0, Math.floor(t * 1.4))) : plain;

  if (p.kind === "stamp") {
    const size = Math.min(130, (box.w * 0.82) / (p.text.length * 0.62));
    return (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            transform: `rotate(-9deg) scale(${2.3 - 1.3 * pop(t, { damping: 14, stiffness: 260 })})`,
            opacity: Math.min(1, t / 3),
            border: `12px solid ${s.colors.accent}`,
            borderRadius: 16,
            padding: "12px 36px",
            fontFamily: type.display,
            fontWeight: type.displayWeight,
            fontSize: size,
            letterSpacing: 5,
            color: s.colors.accent,
            textTransform: "uppercase",
            whiteSpace: "nowrap",
            textShadow: "0 0 18px rgba(0,0,0,0.6)",
            boxShadow: "inset 0 0 0 4px rgba(0,0,0,0.15)",
          }}
        >
          {p.text}
        </div>
      </div>
    );
  }

  const enter: React.CSSProperties = {
    transform: `translateY(${(1 - k) * -90}px) rotate(${r + (1 - k) * 8}deg)`,
    opacity: Math.min(1, k * 2),
    filter: SHADOW,
  };

  if (p.kind === "polaroid") {
    const w = Math.min(box.w * 0.62, box.h * 0.78, 560);
    return (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ ...enter, width: w, padding: `${w * 0.05}px ${w * 0.05}px ${w * 0.04}px`, background: mix("#f1ede2", s.colors.bg, 0.08), position: "relative" }}>
          <div style={{ position: "absolute", top: -22, left: "50%", width: w * 0.36, height: 44, transform: "translateX(-50%) rotate(-3deg)", background: "rgba(232, 224, 200, 0.55)" }} />
          <div
            style={{
              height: w * 0.82,
              background: `radial-gradient(circle at 50% 45%, ${mix(s.colors.paper2, s.colors.highlight, 0.12)}, ${mix(s.colors.bg, "#000000", 0.4)} 78%)`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {p.icon && (
              <div style={{ filter: "saturate(0.6) brightness(0.85)" }}>
                <PaperIcon name={p.icon} size={w * 0.5} depth={0.5} />
              </div>
            )}
          </div>
          <div style={{ fontFamily: fontFamily("Caveat"), fontWeight: 700, fontSize: fitFont(p.text, 52, w * 0.9, 0.42), color: INK_TEXT, textAlign: "center", marginTop: 10, lineHeight: 1.05 }}>
            {p.text}
          </div>
        </div>
      </div>
    );
  }

  if (p.kind === "magnifier") {
    const w = Math.min(box.w, 900);
    const size = fitFont(plain, 76, w - 80, 0.6);
    const sweep = interpolate(t - reveal, [0, 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const lens = Math.min(170, box.h * 0.34);
    const lx = 40 + sweep * (w - 80);
    const ly = box.h / 2;
    const done = interpolate(t - reveal, [30, 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const text = (style: React.CSSProperties) => (
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 40px", boxSizing: "border-box", fontFamily: typewriter, fontSize: size, lineHeight: 1.15, textAlign: "center", ...style }}>
        {plain}
      </div>
    );
    return (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ ...enter, filter: undefined, position: "relative", width: w, height: box.h, opacity: Math.min(1, k * 2) }}>
          {p.label && (
            <div style={{ position: "absolute", top: -6, left: 40 }}>
              <Label text={p.label} color={s.colors.highlight} />
            </div>
          )}
          {text({ color: s.colors.muted, opacity: 0.3, filter: "blur(7px)" })}
          {text({ color: s.colors.highlight, clipPath: done < 1 && t >= reveal ? `circle(${lens}px at ${lx}px ${ly}px)` : undefined, opacity: t >= reveal ? 1 : 0, textShadow: `0 0 16px ${s.colors.highlight}` })}
          {t >= reveal && done < 1 && (
            <svg style={{ position: "absolute", left: lx - lens - 20, top: ly - lens - 20, overflow: "visible", opacity: 1 - done }} width={(lens + 20) * 2} height={(lens + 20) * 2}>
              <circle cx={lens + 20} cy={lens + 20} r={lens} fill="rgba(255,240,200,0.06)" stroke="#d9d2bf" strokeWidth={14} />
              <line x1={lens + 20 + lens * 0.72} y1={lens + 20 + lens * 0.72} x2={lens + 20 + lens * 1.35} y2={lens + 20 + lens * 1.35} stroke="#d9d2bf" strokeWidth={26} strokeLinecap="round" />
            </svg>
          )}
        </div>
      </div>
    );
  }

  // note and redacted: a typed index card
  const w = Math.min(box.w, 820);
  // lines written on their own (a list) stay one line each: size by the longest
  const longest = Math.max(...plain.split("\n").map((line) => line.length));
  const size = Math.min(fitFont(plain, 50, w - 90, 0.6), plain.includes("\n") ? (w - 92) / (longest * 0.6) : 50);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          ...enter,
          width: w,
          padding: "34px 46px 40px",
          boxSizing: "border-box",
          background: `repeating-linear-gradient(180deg, transparent 0 ${size * 1.3 - 2}px, rgba(70, 110, 170, 0.18) ${size * 1.3 - 2}px ${size * 1.3}px), ${card}`,
          borderTop: `6px solid ${s.colors.accent}`,
        }}
      >
        {p.label && <Label text={p.label} color={s.colors.accent} />}
        <div style={{ fontFamily: typewriter, fontSize: size, lineHeight: 1.3, color: INK_TEXT, whiteSpace: "pre-wrap" }}>
          {p.kind === "redacted"
            ? parts(p.text).map((part, i) => {
                if (!part.secret) return <span key={i}>{part.text}</span>;
                const lift = interpolate(t - reveal, [0, 8], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
                return (
                  <span key={i} style={{ position: "relative", color: s.colors.accent }}>
                    {part.text}
                    <span style={{ position: "absolute", left: -4, right: -4, top: "8%", bottom: "4%", background: "#0b0b10", transform: `scaleX(${lift})`, transformOrigin: "right" }} />
                  </span>
                );
              })
            : typed}
        </div>
      </div>
    </div>
  );
};
