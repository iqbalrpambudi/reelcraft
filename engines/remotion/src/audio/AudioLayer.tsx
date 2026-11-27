import React from "react";
import { Audio, interpolate, Sequence, staticFile } from "remotion";
import type { VideoProps } from "../lib/resolve";

const RAMP = 8; // frames to duck / unduck

/** 0 = no narration nearby, 1 = narration playing. */
const duckAmount = (f: number, intervals: [number, number][]) => {
  let d = 0;
  for (const [s, e] of intervals) {
    if (f >= s && f <= e) return 1;
    if (f < s) d = Math.max(d, 1 - (s - f) / RAMP);
    if (f > e) d = Math.max(d, 1 - (f - e) / RAMP);
  }
  return Math.max(0, d);
};

export const AudioLayer: React.FC<{ props: VideoProps }> = ({ props }) => {
  const { music, durationInFrames, narrationIntervals } = props;
  return (
    <>
      {props.scenes.map((s) =>
        s.audio ? (
          <Sequence key={`vo-${s.id}`} from={s.from + s.audioOffset} name={`VO ${s.id}`} layout="none">
            <Audio src={staticFile(s.audio)} />
          </Sequence>
        ) : null,
      )}
      {props.scenes.flatMap((s) =>
        s.sfx.map((x, i) => (
          <Sequence key={`sfx-${s.id}-${i}`} from={x.from} name={`SFX ${x.cue}`} layout="none">
            <Audio src={staticFile(x.file)} volume={x.volume} />
          </Sequence>
        )),
      )}
      {music && (
        <Audio
          src={staticFile(music.file)}
          loop
          // Without this the volume callback's frame restarts every loop and ducking drifts out of sync.
          loopVolumeCurveBehavior="extend"
          volume={(f) => {
            const fade = interpolate(f, [0, 15, durationInFrames - 45, durationInFrames], [0, 1, 1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const duck = 1 - duckAmount(f, narrationIntervals) * (1 - music.duckTo);
            return music.volume * duck * fade;
          }}
        />
      )}
    </>
  );
};
