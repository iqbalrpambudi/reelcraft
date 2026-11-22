import React from "react";
import { Easing, interpolate } from "remotion";
import { tilt, useLanguage, usePop, useStyle } from "../lib/context";
import { Paper, PaperIcon, TornStrip } from "../paper/Paper";
import { fitFont, useType } from "../paper/text";
import { resolveColor, textOn } from "../styles/presets";
import { FPS } from "../lib/resolve";
import { useItemTimes } from "./IconElements";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const ListReveal: React.FC<ElementComponentProps<ElementProps<"list-reveal">>> = ({ p, t, box, el, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const n = p.items.length;
  const titleH = p.title ? 120 : 0;
  const rowH = Math.min(170, (box.h - titleH) / n);
  const fs = Math.min(58, rowH * 0.42);
  const times = useItemTimes(n, p.stagger, p.itemsAt, el.enterFrame);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 14 }}>
      {p.title && (
        <div style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: 72, color: s.colors.ink, textAlign: "center", marginBottom: 12, transform: `scale(${pop(t)})` }}>
          {p.title}
        </div>
      )}
      {p.items.map((item, i) => {
        const lt = t - times[i] - (p.title ? 6 : 0);
        const k = pop(lt, { damping: 11 });
        const marker =
          p.marker === "check" || p.marker === "cross" ? (
            <PaperIcon name={p.marker} size={rowH * 0.62} color={p.marker === "check" ? "accent2" : "accent"} />
          ) : (
            <div
              style={{
                width: rowH * 0.56,
                height: rowH * 0.56,
                borderRadius: "50%",
                background: s.colors.accent,
                color: s.colors.paper,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: type.display,
                fontWeight: type.displayWeight,
                fontSize: rowH * 0.32,
              }}
            >
              {p.marker === "number" ? i + 1 : ""}
            </div>
          );
        return (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 22,
              transform: `translateX(${(1 - k) * -box.w}px) rotate(${tilt(`${seed}-${i}`, 1.5)}deg)`,
              opacity: lt < 0 ? 0 : 1,
            }}
          >
            <div style={{ flexShrink: 0, transform: `scale(${pop(lt - 4, { damping: 8 })})` }}>{marker}</div>
            <Paper style={{ flex: 1, padding: "18px 30px" }} depth={0.7}>
              <div style={{ fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: fs, color: s.colors.ink, lineHeight: 1.15 }}>{item}</div>
            </Paper>
          </div>
        );
      })}
    </div>
  );
};

const formatNum = (v: number, decimals: number, lang: string) =>
  new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v);

export const BarChart: React.FC<ElementComponentProps<ElementProps<"bar-chart">>> = ({ p, t, box }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const lang = useLanguage();
  const max = p.max ?? Math.max(...p.bars.map((b) => b.value)) * 1.1;
  const titleH = p.title ? 110 : 0;
  const chartH = box.h - titleH - 150;
  const n = p.bars.length;
  const barW = Math.min(170, ((box.w - 80) / n) * 0.66);
  const k0 = pop(t);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Paper style={{ width: box.w * 0.96, height: box.h * 0.96, transform: `scale(${0.8 + 0.2 * k0})`, opacity: Math.min(1, k0 * 2) }} depth={1}>
        {p.title && (
          <div style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: 58, color: s.colors.ink, textAlign: "center", paddingTop: 36 }}>{p.title}</div>
        )}
        <div style={{ position: "absolute", left: 40, right: 40, bottom: 110, height: chartH, display: "flex", alignItems: "flex-end", justifyContent: "space-around" }}>
          {p.bars.map((b, i) => {
            const grow = interpolate(t - 6 - i * 5, [0, 20], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.4)) });
            const h = Math.max(6, (b.value / max) * chartH * grow);
            const isHi = p.highlight === i;
            const col = resolveColor(s, b.color ?? (isHi ? "accent" : "accent2"), "accent2");
            return (
              <div key={i} style={{ position: "relative", width: barW, height: h }}>
                <div style={{ position: "absolute", bottom: h + 12, width: "100%", textAlign: "center", fontFamily: type.display, fontWeight: type.displayWeight, fontSize: 44, color: s.colors.ink, opacity: grow > 0.05 ? 1 : 0 }}>
                  {formatNum(b.value * Math.min(1, grow), Number.isInteger(b.value) ? 0 : 1, lang)}
                  {p.unit}
                </div>
                <Paper color={col} radius={6} depth={isHi ? 1.2 : 0.8} style={{ width: "100%", height: "100%" }} />
                <div style={{ position: "absolute", top: h + 18, width: barW + 40, left: -20, textAlign: "center", fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: 34, color: s.colors.muted, lineHeight: 1.05 }}>
                  {b.label}
                </div>
              </div>
            );
          })}
        </div>
      </Paper>
    </div>
  );
};

export const NumberCounter: React.FC<ElementComponentProps<ElementProps<"number-counter">>> = ({ p, t, box, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const lang = useLanguage();
  const k = pop(t, { damping: 9 });
  const v = interpolate(t - 4, [0, p.seconds * FPS], [p.from, p.to], { ...clamp, easing: Easing.out(Easing.cubic) });
  const text = `${p.prefix}${formatNum(v, p.decimals, lang)}${p.suffix}`;
  const finalText = `${p.prefix}${formatNum(p.to, p.decimals, lang)}${p.suffix}`;
  const fs = Math.min(230, (box.w * 0.85) / (finalText.length * 0.62));
  const bg = resolveColor(s, p.color, "accent");
  const done = t - 4 >= p.seconds * FPS;
  const settle = done ? pop(t - 4 - p.seconds * FPS, { damping: 7 }) : 0;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 30 }}>
      <Paper color={bg} radius={40} depth={1.4} style={{ padding: "30px 60px", transform: `scale(${k * (1 + settle * 0.06 - (done ? 0.06 : 0))}) rotate(${tilt(seed, 3)}deg)` }}>
        <div style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: fs, color: textOn(s, bg), lineHeight: 1.05, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{text}</div>
      </Paper>
      {p.label && (
        <TornStrip width={Math.min(box.w * 0.9, 80 + p.label.length * 24)} height={86} color={s.colors.paper} seed={`${seed}-l`} style={{ transform: `scale(${pop(t - 8)}) rotate(${tilt(`${seed}-l`, 3)}deg)` }}>
          <span style={{ fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: fitFont(p.label, 44, box.w * 0.8), color: s.colors.ink }}>{p.label}</span>
        </TornStrip>
      )}
    </div>
  );
};

export const Compare: React.FC<ElementComponentProps<ElementProps<"compare">>> = ({ p, t, box, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const colW = box.w * 0.46;
  const side = (c: ElementProps<"compare">["left"], dir: -1 | 1, delay: number) => {
    const k = pop(t - delay, { damping: 11 });
    const bg = resolveColor(s, c.color, dir < 0 ? "accent2" : "accent");
    const ink = textOn(s, bg);
    return (
      <Paper
        color={bg}
        depth={1.1}
        style={{ width: colW, height: box.h * 0.92, padding: "40px 28px", boxSizing: "border-box", transform: `translateX(${(1 - k) * dir * box.w}px) rotate(${tilt(`${seed}${dir}`, 2)}deg)` }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
          {c.icon && <PaperIcon name={c.icon} size={Math.min(200, colW * 0.6)} />}
          <div style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: fitFont(c.title, 62, colW - 56), color: ink, textAlign: "center", lineHeight: 1.05 }}>{c.title}</div>
          {c.points.map((pt, i) => (
            <div key={i} style={{ fontFamily: type.body, fontWeight: type.bodyWeight, fontSize: 38, color: ink, textAlign: "center", lineHeight: 1.15, opacity: interpolate(t - delay - 10 - i * 6, [0, 6], [0, 1], clamp) }}>
              {pt}
            </div>
          ))}
        </div>
      </Paper>
    );
  };
  const vk = pop(t - 14, { damping: 7 });
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      {side(p.left, -1, 0)}
      {side(p.right, 1, 5)}
      <div style={{ position: "absolute", left: "50%", top: "50%", transform: `translate(-50%, -50%) scale(${vk}) rotate(-8deg)` }}>
        <Paper color="ink" radius={100} depth={1.5} style={{ width: 150, height: 150, display: "flex" }}>
          <div style={{ width: 150, height: 150, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: type.display, fontWeight: type.displayWeight, fontSize: 58, color: s.colors.paper }}>{p.vs}</div>
        </Paper>
      </div>
    </div>
  );
};
