import React from "react";
import type { CustomScene } from "../custom/kit";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";

// "@project-scenes" is the rendered project's scenes/ folder (bundler alias, scripts/remotion.ts)
const scenes = import.meta.webpackContext("@project-scenes", { recursive: false, regExp: /^\.\/[\w-]+\.tsx$/ });

/** A scene the agent wrote for this video only, for what the catalog can't draw. */
export const Custom: React.FC<ElementComponentProps<ElementProps<"custom">>> = ({ p, t, box, seed }) => {
  const key = `./${p.scene}.tsx`;
  if (!scenes.keys().includes(key))
    return <div style={{ background: "#ff2d55", color: "white", font: "28px monospace", padding: 20 }}>scenes/{p.scene}.tsx not found</div>;
  const Scene = (scenes(key) as { default: CustomScene }).default;
  return <Scene t={t} box={box} data={p.data} seed={seed} />;
};
