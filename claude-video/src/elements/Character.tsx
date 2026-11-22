import React from "react";
import { random } from "remotion";
import { tilt, usePop, useStyle } from "../lib/context";
import { Paper } from "../paper/Paper";
import { fitFont, useType } from "../paper/text";
import { resolveColor } from "../styles/presets";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

type Arm = { a1: number; a2: number };
type Pose = { L: Arm; R: Arm; bodyRot: number; bodyY: number; headRot: number };

// Angles in degrees. 0 = hanging down. Right arm (screen right) raises with negative angles.
const pose = (name: ElementProps<"character">["pose"], t: number): Pose => {
  const sway = Math.sin(t / 18);
  switch (name) {
    case "wave":
      return { L: { a1: 10, a2: 6 }, R: { a1: -125, a2: -45 + Math.sin(t / 3.2) * 28 }, bodyRot: sway * 1.5, bodyY: 0, headRot: 4 };
    case "think":
      return { L: { a1: 14, a2: 70 }, R: { a1: -20, a2: 160 }, bodyRot: -2, bodyY: 0, headRot: -8 + sway * 2 };
    case "point":
      return { L: { a1: 8, a2: 4 }, R: { a1: -92 + sway * 3, a2: -6 }, bodyRot: -3, bodyY: 0, headRot: -5 };
    case "cheer": {
      const b = Math.abs(Math.sin(t / 5));
      return { L: { a1: 150 + b * 12, a2: 12 }, R: { a1: -150 - b * 12, a2: -12 }, bodyRot: 0, bodyY: -b * 22, headRot: sway * 4 };
    }
    case "shrug": {
      const b = Math.min(1, Math.max(0, Math.sin(t / 10)));
      return { L: { a1: 40, a2: 95 }, R: { a1: -40, a2: -95 }, bodyRot: 0, bodyY: -b * 6, headRot: 10 * b };
    }
    default:
      return { L: { a1: 10 + sway * 3, a2: 6 }, R: { a1: -10 - sway * 3, a2: -6 }, bodyRot: sway * 1.2, bodyY: 0, headRot: sway * 2 };
  }
};

const ArmShape: React.FC<{ x: number; y: number; arm: Arm; shirt: string; skin: string }> = ({ x, y, arm, shirt, skin }) => (
  <g transform={`translate(${x} ${y}) rotate(${arm.a1})`}>
    <rect x={-13} y={-6} width={26} height={64} rx={13} fill={shirt} />
    <g transform={`translate(0 52) rotate(${arm.a2})`}>
      <rect x={-11} y={-4} width={22} height={56} rx={11} fill={skin} />
      <circle cx={0} cy={56} r={15} fill={skin} />
    </g>
  </g>
);

export const Character: React.FC<ElementComponentProps<ElementProps<"character">>> = ({ p, t, box, seed }) => {
  const s = useStyle();
  const type = useType();
  const pop = usePop();
  const k = pop(t, { damping: 11 });
  const P = pose(p.pose, t);
  const skin = resolveColor(s, p.skin, "accent3");
  const shirt = resolveColor(s, p.shirt, "accent");
  const pants = resolveColor(s, p.pants, "ink");
  const hair = resolveColor(s, p.hair, "ink");
  const inkC = s.colors.ink;

  // Blink for 3 frames roughly every 2.5–4 s.
  const period = 75 + Math.floor(random(`${seed}-blink`) * 45);
  const blink = t % period < 4 && t > 10 ? 0.15 : 1;

  const scale = Math.min(box.h / 440, box.w / 300) * (p.speech ? 0.82 : 1);
  const W = 240 * scale;
  const H = 410 * scale;

  const mouth = {
    smile: <path d="M104 128 Q120 142 136 128" stroke={inkC} strokeWidth={5} fill="none" strokeLinecap="round" />,
    happy: <path d="M102 124 Q120 152 138 124 Z" fill={inkC} />,
    surprised: <ellipse cx={120} cy={134} rx={8} ry={11} fill={inkC} />,
    worried: <path d="M106 136 Q120 126 134 136" stroke={inkC} strokeWidth={5} fill="none" strokeLinecap="round" />,
    neutral: <path d="M108 132 L132 132" stroke={inkC} strokeWidth={5} strokeLinecap="round" />,
  }[p.expression];

  const brows =
    p.expression === "worried" || p.expression === "surprised" ? (
      <>
        <path d={p.expression === "worried" ? "M92 86 L110 82" : "M92 80 L110 78"} stroke={inkC} strokeWidth={4} strokeLinecap="round" />
        <path d={p.expression === "worried" ? "M148 86 L130 82" : "M148 80 L130 78"} stroke={inkC} strokeWidth={4} strokeLinecap="round" />
      </>
    ) : null;

  const hairBack =
    p.hairStyle === "long" ? <rect x={66} y={70} width={108} height={140} rx={50} fill={hair} /> : p.hairStyle === "hijab" ? (
      <>
        <path d="M58 120 L182 120 L196 200 L44 200 Z" fill={hair} />
        <circle cx={120} cy={104} r={62} fill={hair} />
      </>
    ) : p.hairStyle === "bald" ? null : (
      <circle cx={120} cy={96} r={55} fill={hair} />
    );
  const hairFront =
    p.hairStyle === "short" || p.hairStyle === "long" || p.hairStyle === "bun" ? (
      <>
        <ellipse cx={104} cy={64} rx={40} ry={18} fill={hair} transform="rotate(-14 104 64)" />
        {p.hairStyle === "bun" && <circle cx={120} cy={38} r={22} fill={hair} />}
      </>
    ) : null;

  const figure = (
    <svg width={W} height={H} viewBox="0 0 240 410" style={{ overflow: "visible", transform: p.flip ? "scaleX(-1)" : undefined }}>
      <g filter="url(#pc-icon)">
        <g transform={`translate(0 ${P.bodyY}) rotate(${P.bodyRot} 120 390)`}>
          {/* legs */}
          <rect x={88} y={262} width={28} height={124} rx={12} fill={pants} />
          <rect x={124} y={262} width={28} height={124} rx={12} fill={pants} />
          <ellipse cx={98} cy={390} rx={24} ry={11} fill={inkC} />
          <ellipse cx={144} cy={390} rx={24} ry={11} fill={inkC} />
          {hairBack && p.hairStyle === "long" && hairBack}
          {/* arms behind body when raised high look better in front; keep them in front */}
          <rect x={68} y={150} width={104} height={135} rx={36} fill={shirt} />
          <g transform={`rotate(${P.headRot} 120 150)`}>
            {p.hairStyle !== "long" && hairBack}
            {p.hairStyle === "hijab" ? (
              <ellipse cx={120} cy={110} rx={40} ry={46} fill={skin} />
            ) : (
              <>
                <rect x={110} y={138} width={20} height={20} fill={skin} />
                <circle cx={120} cy={104} r={50} fill={skin} />
              </>
            )}
            {hairFront}
            <ellipse cx={102} cy={104} rx={6} ry={8 * blink} fill={inkC} />
            <ellipse cx={138} cy={104} rx={6} ry={8 * blink} fill={inkC} />
            <circle cx={92} cy={124} r={8} fill={s.colors.accent} opacity={0.35} />
            <circle cx={148} cy={124} r={8} fill={s.colors.accent} opacity={0.35} />
            {brows}
            {mouth}
          </g>
          <ArmShape x={80} y={168} arm={P.L} shirt={shirt} skin={skin} />
          <ArmShape x={160} y={168} arm={P.R} shirt={shirt} skin={skin} />
        </g>
      </g>
    </svg>
  );

  const sk = pop(t - 10, { damping: 10 });
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end" }}>
      {p.speech && (
        <div style={{ transform: `scale(${sk}) rotate(${tilt(`${seed}-sp`, 3)}deg)`, transformOrigin: "30% 100%", marginBottom: 18 }}>
          <Paper radius={40} depth={1} style={{ padding: "26px 40px", maxWidth: box.w * 0.85 }}>
            <div style={{ fontFamily: type.display, fontWeight: type.displayWeight, fontSize: fitFont(p.speech, 54, box.w * 0.7), color: s.colors.ink, textAlign: "center", lineHeight: 1.12 }}>
              {p.speech}
            </div>
          </Paper>
        </div>
      )}
      <div style={{ transform: `translateY(${(1 - k) * (H + 80)}px)`, filter: `drop-shadow(0 ${s.shadowDepth}px ${s.shadowDepth * 1.2}px ${s.colors.shadow})` }}>{figure}</div>
    </div>
  );
};
