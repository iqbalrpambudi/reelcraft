import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { stepFrame, tilt, usePop, useStyle } from "../lib/context";
import type { VideoProps } from "../lib/resolve";
import { Paper } from "../paper/Paper";
import { useType } from "../paper/text";
import { isDarkPaper } from "../styles/presets";

type CapWord = { text: string; start: number; end: number };
type Page = { words: CapWord[]; start: number; end: number; key: string };

const MAX_GAP = 15; // frames of silence that force a new page

/** Group absolute word timings into short caption pages (2–4 words). */
export const buildPages = (props: VideoProps): Page[] => {
  const pages: Page[] = [];
  for (const scene of props.scenes) {
    if (!scene.captions || scene.words.length === 0) continue;
    let cur: CapWord[] = [];
    const flush = () => {
      if (cur.length === 0) return;
      pages.push({ words: cur, start: cur[0].start, end: cur[cur.length - 1].end, key: `${scene.id}-${pages.length}` });
      cur = [];
    };
    scene.words.forEach((w, i) => {
      const word = { text: w.text, start: scene.from + w.start, end: scene.from + w.end };
      const prev = cur[cur.length - 1];
      if (prev && (cur.length >= props.captions.maxWords || word.start - prev.end > MAX_GAP)) flush();
      cur.push(word);
      if (/[.,!?;:…]$/.test(w.text) && i < scene.words.length - 1) flush();
    });
    flush();
  }
  // Each page stays until the next one starts (if close), otherwise a beat after its last word.
  pages.forEach((p, i) => {
    const next = pages[i + 1];
    p.end = next && next.start - p.end < 20 ? next.start : p.end + 10;
  });
  return pages;
};

export const WordCaptions: React.FC<{ props: VideoProps }> = ({ props }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const frame = stepFrame(useCurrentFrame(), s.step);
  const pages = useMemo(() => buildPages(props), [props]);
  if (!props.captions.enabled) return null;
  const page = pages.find((p) => frame >= p.start && frame < p.end);
  if (!page) return null;

  const upper = props.captions.uppercase ?? s.captionUppercase;
  const plain = s.captionStyle === "word";
  const outline = s.captionStyle === "outline" || plain;
  const fs = plain ? 58 : upper ? 68 : 74;
  const k = pop(frame - page.start, { damping: 12, stiffness: 220 });
  const card = (children: React.ReactNode) =>
    outline ? (
      <div style={{ maxWidth: 960, padding: "16px 26px", transform: `scale(${0.9 + 0.1 * k})`, opacity: Math.min(1, k * 2) }}>{children}</div>
    ) : (
      <Paper
        color="paper"
        radius={4}
        depth={0.8}
        style={{ maxWidth: 960, padding: "16px 26px", transform: `scale(${0.85 + 0.15 * k}) rotate(${tilt(page.key, 1.6)}deg)`, opacity: Math.min(1, k * 2) }}
      >
        {children}
      </Paper>
    );

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 5000 }}>
      <div style={{ position: "absolute", top: 1370, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        {card(
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", lineHeight: 1.22 }}>
            {page.words.map((w, i) => {
              const active = !plain && frame >= w.start && (i === page.words.length - 1 ? frame < page.end : frame < page.words[i + 1].start);
              const spoken = frame >= w.start;
              const wk = pop(frame - w.start, { damping: 9, stiffness: 260 });
              return (
                <span
                  key={i}
                  style={{
                    position: "relative",
                    margin: "0 0.22em",
                    fontFamily: type.display,
                    fontWeight: type.displayWeight,
                    fontSize: fs,
                    textTransform: upper ? "uppercase" : undefined,
                    color: active ? s.colors.highlightInk : outline ? "#ffffff" : s.colors.ink,
                    opacity: spoken || outline ? 1 : 0.45,
                    display: "inline-block",
                    transform: active ? `scale(${1 + 0.08 * wk}) rotate(${outline ? 0 : tilt(`${page.key}-${i}`, 3)}deg)` : undefined,
                    WebkitTextStroke: outline && !active ? `${plain ? 8 : 10}px ${isDarkPaper(s) ? s.colors.bg : s.colors.ink}` : undefined,
                    paintOrder: "stroke fill",
                  }}
                >
                  {active && (
                    <span
                      style={{
                        position: "absolute",
                        inset: "0.04em -0.14em 0.02em",
                        background: s.colors.highlight,
                        borderRadius: 10,
                        zIndex: -1,
                      }}
                    />
                  )}
                  <span style={{ position: "relative" }}>{w.text}</span>
                </span>
              );
            })}
          </div>,
        )}
      </div>
    </AbsoluteFill>
  );
};
