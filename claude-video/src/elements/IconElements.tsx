import React from "react";
import { Img, interpolate, random, staticFile } from "remotion";
import { tilt, usePop, useScene, useStyle } from "../lib/context";
import { FPS, resolveTimeRef } from "../lib/resolve";
import type { TimeRef } from "../schema/storyboard";
import { PaperIcon, TornStrip } from "../paper/Paper";
import { paperFilter } from "../paper/PaperDefs";
import { useType } from "../paper/text";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

const ICON_SIZE = { s: 260, m: 380, l: 520, xl: 680 };

/** Paper scraps that fly out once when something pops in. */
export const Burst: React.FC<{ t: number; seed: string; radius: number }> = ({ t, seed, radius }) => {
  const s = useStyle();
  if (t < 0 || t > 22) return null;
  const colors = [s.colors.accent, s.colors.accent2, s.colors.accent3, s.colors.paper];
  const k = interpolate(t, [0, 22], [0, 1]);
  return (
    <>
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2 + random(`${seed}-a${i}`) * 0.4;
        const d = radius * (0.55 + random(`${seed}-d${i}`) * 0.5) * (1 - Math.pow(1 - k, 3));
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: 26,
              height: 14,
              background: colors[i % 4],
              opacity: 1 - k * k,
              transform: `translate(${Math.cos(a) * d - 13}px, ${Math.sin(a) * d - 7 + k * k * 60}px) rotate(${a * 57 + k * 200}deg)`,
              filter: paperFilter(s.colors.shadow, s.shadowDepth, 0.2, false),
            }}
          />
        );
      })}
    </>
  );
};

const Label: React.FC<{ text: string; seed: string; t: number; maxW: number }> = ({ text, seed, t, maxW }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const k = pop(t);
  const fs = text.length > 18 ? 40 : 50;
  const w = Math.min(maxW, 70 + text.length * fs * 0.55);
  return (
    <TornStrip width={w} height={fs * 1.9} color={s.colors.paper} seed={seed} style={{ transform: `scale(${k}) rotate(${tilt(seed, 3)}deg)` }}>
      <span style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: fs, color: s.colors.ink, textAlign: "center", lineHeight: 1 }}>{text}</span>
    </TornStrip>
  );
};

export const IconPop: React.FC<ElementComponentProps<ElementProps<"icon-pop">>> = ({ p, t, box, seed }) => {
  const pop = usePop();
  const labelH = p.label ? 120 : 0;
  const size = Math.min(ICON_SIZE[p.size], box.w * 0.9, box.h - labelH - 20);
  const k = pop(t, { damping: p.motion === "pop" ? 8 : 11 });
  let transform = "";
  if (p.motion === "pop") transform = `scale(${k}) rotate(${(1 - k) * -25}deg)`;
  if (p.motion === "drop") transform = `translateY(${(1 - k) * -box.h}px) rotate(${(1 - k) * 15}deg)`;
  if (p.motion === "float") transform = `scale(${k}) translateY(${Math.sin(t / 14) * 16}px) rotate(${Math.sin(t / 22) * 4}deg)`;
  if (p.motion === "wiggle") transform = `scale(${k}) rotate(${Math.sin(t / 3.5) * 7 * Math.exp(-t / 40)}deg)`;
  const reveal = interpolate(t, [0, 12], [0.3, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 24 }}>
      <div style={{ position: "relative", width: size, height: size }}>
        {p.burst && <Burst t={t - 2} seed={seed} radius={size * 0.75} />}
        <div style={{ transform: `${transform} rotate(${tilt(seed, 4)}deg)` }}>
          <PaperIcon name={p.icon} size={size} color={p.color} reveal={reveal} depth={1.4} />
        </div>
      </div>
      {p.label && <Label text={p.label} seed={`${seed}-l`} t={t - 8} maxW={box.w * 0.9} />}
    </div>
  );
};

const itemFrame = (i: number, stagger: number, itemsAt: TimeRef[] | undefined, enter: number, ctx: Parameters<typeof resolveTimeRef>[1]) => {
  const ref = itemsAt?.[i];
  if (ref !== undefined) {
    const f = resolveTimeRef(ref, ctx);
    if (f !== null) return f - enter;
  }
  return Math.round(i * stagger * ctx.fps);
};

export const useItemTimes = (count: number, stagger: number, itemsAt: TimeRef[] | undefined, enter: number) => {
  const { scene } = useScene();
  const ctx = { durationInFrames: scene.durationInFrames, outFrames: scene.outFrames, words: scene.words, fps: FPS };
  return Array.from({ length: count }, (_, i) => itemFrame(i, stagger, itemsAt, enter, ctx));
};

export const IconRow: React.FC<ElementComponentProps<ElementProps<"icon-row">>> = ({ p, t, box, el, seed }) => {
  const pop = usePop();
  const n = p.items.length;
  const hasLabels = p.items.some((i) => i.label);
  const size = Math.min((box.w / n) * 0.78, box.h - (hasLabels ? 130 : 0) - 20, 360);
  const times = useItemTimes(n, p.stagger, p.itemsAt, el.enterFrame);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-evenly" }}>
      {p.items.map((it, i) => {
        const lt = t - times[i];
        const k = pop(lt, { damping: 9 });
        return (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18, width: box.w / n }}>
            <div style={{ position: "relative", transform: `translateY(${(1 - k) * 80}px) scale(${k}) rotate(${tilt(`${seed}-${i}`, 6)}deg)` }}>
              <Burst t={lt - 1} seed={`${seed}-${i}`} radius={size * 0.6} />
              <PaperIcon name={it.icon} size={size} color={it.color} depth={1.2} />
            </div>
            {it.label && <Label text={it.label} seed={`${seed}-l${i}`} t={lt - 5} maxW={box.w / n - 10} />}
          </div>
        );
      })}
    </div>
  );
};

export const Sticker: React.FC<ElementComponentProps<ElementProps<"sticker">>> = ({ p, t, box, seed }) => {
  const s = useStyle();
  const pop = usePop();
  const k = pop(t, { damping: 9 });
  const b = 7;
  const border = p.border
    ? [`${b}px 0`, `-${b}px 0`, `0 ${b}px`, `0 -${b}px`].map((o) => `drop-shadow(${o} 0 ${s.colors.paper})`).join(" ")
    : "";
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 20 }}>
      <Img
        src={staticFile(p.src)}
        style={{
          maxWidth: box.w * 0.85,
          maxHeight: box.h - (p.caption ? 140 : 20),
          objectFit: "contain",
          transform: `scale(${k}) rotate(${p.rotate + (1 - k) * 20}deg)`,
          filter: `${border} ${paperFilter(s.colors.shadow, s.shadowDepth, 1.3, false)}`,
        }}
      />
      {p.caption && <Label text={p.caption} seed={`${seed}-c`} t={t - 8} maxW={box.w * 0.9} />}
    </div>
  );
};
