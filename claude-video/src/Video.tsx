import React, { useMemo } from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { AudioLayer } from "./audio/AudioLayer";
import { WordCaptions } from "./captions/WordCaptions";
import { ElementView } from "./elements/registry";
import { LanguageProvider, SceneProvider, StyleProvider } from "./lib/context";
import type { VideoProps } from "./lib/resolve";
import { SceneBackground } from "./paper/Backgrounds";
import { GrainOverlay, PaperDefs } from "./paper/PaperDefs";
import { fontFamily } from "./styles/fonts";
import { resolveStyle } from "./styles/presets";
import { SceneShell } from "./transitions/SceneShell";

export type PapercutProps = { slug: string; data?: VideoProps };

const Missing: React.FC<{ slug: string }> = ({ slug }) => (
  <AbsoluteFill style={{ background: "#222", color: "#fff", font: "48px sans-serif", padding: 80, justifyContent: "center" }}>
    No props for "{slug}". Run: pnpm props {slug}
  </AbsoluteFill>
);

export const PapercutShort: React.FC<PapercutProps> = ({ slug, data }) => {
  const style = useMemo(() => (data ? resolveStyle(data.style, data.styleOverrides) : null), [data]);
  if (!data || !style) return <Missing slug={slug} />;
  // Load fonts up front so the first frame already uses them.
  fontFamily(style.fonts.display);
  fontFamily(style.fonts.body);

  return (
    <LanguageProvider value={data.language}>
      <StyleProvider style={style}>
        <AbsoluteFill style={{ background: style.colors.bg }}>
          <PaperDefs />
          {data.scenes.map((scene, i) => {
            const inHalf = Math.ceil(scene.inFrames / 2);
            const outHalf = Math.floor(scene.outFrames / 2);
            const outType = i < data.scenes.length - 1 ? scene.transitionOut : "cut";
            return (
              <Sequence
                key={scene.id}
                name={`${scene.id} ${scene.mode}`}
                from={scene.from - inHalf}
                durationInFrames={scene.durationInFrames + inHalf + outHalf}
                premountFor={20}
              >
                <SceneProvider scene={scene} style={style} offset={inHalf}>
                  <SceneShell scene={scene} outType={outType}>
                    {scene.mode === "2d" && <SceneBackground />}
                    {scene.mode === "3d" && <AbsoluteFill style={{ background: style.three.background }} />}
                    {scene.elements.map((el) => (
                      <ElementView key={el.index} el={el} sceneId={scene.id} />
                    ))}
                  </SceneShell>
                </SceneProvider>
              </Sequence>
            );
          })}
          <WordCaptions props={data} />
          <GrainOverlay />
          <AudioLayer props={data} />
        </AbsoluteFill>
      </StyleProvider>
    </LanguageProvider>
  );
};
