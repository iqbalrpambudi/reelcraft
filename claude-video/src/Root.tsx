import React from "react";
import { Composition, staticFile, type CalculateMetadataFunction } from "remotion";
import { FPS, HEIGHT, WIDTH, type VideoProps } from "./lib/resolve";
import { PapercutShort, type PapercutProps } from "./Video";

/** Loads public/projects/<slug>/props.json (written by `pnpm props <slug>`). Duration comes from it. */
const calculateMetadata: CalculateMetadataFunction<PapercutProps> = async ({ props, abortSignal }) => {
  const res = await fetch(staticFile(`projects/${props.slug}/props.json`) + `?v=${Date.now()}`, { signal: abortSignal });
  if (!res.ok) {
    throw new Error(`public/projects/${props.slug}/props.json not found. Run: pnpm props ${props.slug}`);
  }
  const data = (await res.json()) as VideoProps;
  return { durationInFrames: Math.max(1, data.durationInFrames), props: { ...props, data } };
};

export const Root: React.FC = () => (
  <Composition
    id="PapercutShort"
    component={PapercutShort}
    width={WIDTH}
    height={HEIGHT}
    fps={FPS}
    durationInFrames={FPS * 10}
    defaultProps={{ slug: "demo" } as PapercutProps}
    calculateMetadata={calculateMetadata}
  />
);
