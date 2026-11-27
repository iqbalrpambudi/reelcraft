import React from "react";
import { boil, useSteppedSceneFrame, useStyle } from "../lib/context";
import { HEIGHT, WIDTH, type ResolvedElement } from "../lib/resolve";
import type { Slot } from "../schema/storyboard";
import { Character } from "./Character";
import { Clue } from "./Clue";
import { City3D, Headline } from "./City3D";
import { Custom } from "./Custom";
import { BarChart, Compare, ListReveal, NumberCounter } from "./DataElements";
import { EvidenceBoard } from "./EvidenceBoard";
import { GlobeMap } from "./GlobeMap";
import { IconPop, IconRow, Sticker } from "./IconElements";
import { MysterySet } from "./MysterySet";
import { PaperSet } from "./PaperSet";
import { ELEMENT_SCHEMAS, STEADY_ELEMENTS, type ElementType } from "./schemas";
import { CtaEnd, Quote, TextBlock, TitleCard } from "./TextElements";
import { Diorama3D, Object3D } from "./ThreeElements";
import type { ElementComponentProps } from "./types";
import { WorldMap } from "./WorldMap";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const COMPONENTS: Record<ElementType, React.FC<ElementComponentProps<any>>> = {
  "title-card": TitleCard,
  "text-block": TextBlock,
  "icon-pop": IconPop,
  "icon-row": IconRow,
  character: Character,
  "list-reveal": ListReveal,
  "bar-chart": BarChart,
  "number-counter": NumberCounter,
  compare: Compare,
  quote: Quote,
  sticker: Sticker,
  "cta-end": CtaEnd,
  "diorama-3d": Diorama3D,
  "object-3d": Object3D,
  "city-3d": City3D,
  "evidence-board": EvidenceBoard,
  headline: Headline,
  "world-map": WorldMap,
  "globe-map": GlobeMap,
  "mystery-set": MysterySet,
  clue: Clue,
  "paper-set": PaperSet,
  custom: Custom,
};

/**
 * Named slots in px on the 1080x1920 frame. They keep content out of the
 * caption band (y 1360–1560) and the platform UI at the bottom (y > 1600).
 */
export const SLOTS: Record<Exclude<Slot, object>, { x: number; y: number; w: number; h: number }> = {
  top: { x: 60, y: 190, w: 960, h: 540 },
  upper: { x: 60, y: 230, w: 960, h: 760 },
  center: { x: 60, y: 400, w: 960, h: 880 },
  lower: { x: 60, y: 820, w: 960, h: 500 },
  bottom: { x: 60, y: 1000, w: 960, h: 320 },
  full: { x: 0, y: 0, w: WIDTH, h: HEIGHT },
};

export const slotBox = (slot: Slot) =>
  typeof slot === "string"
    ? SLOTS[slot]
    : { x: (slot.x / 100) * WIDTH, y: (slot.y / 100) * HEIGHT, w: (slot.w / 100) * WIDTH, h: (slot.h / 100) * HEIGHT };

const ErrorBox: React.FC<{ msg: string }> = ({ msg }) => (
  <div style={{ background: "#ff2d55", color: "white", font: "28px monospace", padding: 20, whiteSpace: "pre-wrap" }}>{msg}</div>
);

const EXIT_FRAMES = 8;

export const ElementView: React.FC<{ el: ResolvedElement; sceneId: string }> = ({ el, sceneId }) => {
  const style = useStyle();
  const f = useSteppedSceneFrame();
  const type = el.type as ElementType;
  const Comp = COMPONENTS[type];
  const box = slotBox(el.slot);
  const t = f - el.enterFrame;
  if (t < 0) return null;

  let exitK = 0;
  if (el.exitFrame !== null) {
    exitK = Math.min(1, Math.max(0, (f - el.exitFrame) / EXIT_FRAMES));
    if (exitK >= 1) return null;
  }

  const seed = `${sceneId}-${el.index}-${el.seed ?? 0}`;
  let content: React.ReactNode;
  if (!Comp) {
    content = <ErrorBox msg={`Unknown element type "${el.type}"`} />;
  } else {
    const parsed = ELEMENT_SCHEMAS[type].safeParse(el.props);
    content = parsed.success ? (
      <Comp p={parsed.data} t={t} box={{ w: box.w, h: box.h }} el={el} seed={seed} />
    ) : (
      <ErrorBox msg={`${el.type}: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n")}`} />
    );
  }

  const b = STEADY_ELEMENTS.includes(type) ? { x: 0, y: 0, r: 0 } : boil(seed, f, style.step, style.boil);
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        transform: `translate(${b.x}px, ${b.y}px) rotate(${b.r}deg) scale(${1 - exitK * 0.25})`,
        opacity: 1 - exitK,
      }}
    >
      {content}
    </div>
  );
};
