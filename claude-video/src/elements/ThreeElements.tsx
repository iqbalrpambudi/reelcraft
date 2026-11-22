import React, { useMemo } from "react";
import { interpolate, random } from "remotion";
import { usePop, useScene, useSteppedSceneFrame, useStyle } from "../lib/context";
import { useIconColors } from "../paper/Paper";
import { hillShape, shade, skyline } from "../three/paper3d";
import { IconMesh, Sheet, Stage } from "../three/Stage";
import { isDarkPaper, luminance, type StylePreset } from "../styles/presets";
import type { ElementProps } from "./schemas";
import type { ElementComponentProps } from "./types";
import * as THREE from "three";

type Vec3 = [number, number, number];
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const cameraFor = (move: ElementProps<"diorama-3d">["camera"], u: number): { position: Vec3; lookAt: Vec3 } => {
  const e = interpolate(u, [0, 1], [0, 1], { ...clamp, easing: (x) => x * x * (3 - 2 * x) });
  switch (move) {
    case "orbit": {
      const a = interpolate(e, [0, 1], [-0.22, 0.22]);
      return { position: [Math.sin(a) * 10, 0.4, Math.cos(a) * 10], lookAt: [0, 0, -1] };
    }
    case "rise":
      return { position: [0, interpolate(e, [0, 1], [-1.2, 0.9]), 10], lookAt: [0, interpolate(e, [0, 1], [-0.3, 0.2]), -1] };
    case "pan":
      return { position: [interpolate(e, [0, 1], [-0.9, 0.9]), 0.3, 10], lookAt: [interpolate(e, [0, 1], [-0.5, 0.5]), 0, -1] };
    default:
      return { position: [0, interpolate(e, [0, 1], [0.35, 0.05]), interpolate(e, [0, 1], [10.8, 8.6])], lookAt: [0, 0, -1] };
  }
};

const World: React.FC<{ world: ElementProps<"diorama-3d">["world"]; s: StylePreset; f: number; seed: string }> = ({ world, s, f, seed }) => {
  const c = s.colors;
  const iconColors = useIconColors();
  const city = useMemo(() => [0, 1, 2].map((i) => skyline(14, -1.6 - i * 0.5, 0.9 + (2 - i) * 0.7, 1.8 + (2 - i) * 1.0, `${seed}-sky${i}`)), [seed]);
  const shapes = useMemo(() => {
    if (world === "city") return city.map((c) => c.shape);
    if (world === "ocean") return [0, 1, 2, 3].map((i) => hillShape(18, -0.6 - i * 0.55, 0.12, 6 + i * 2, `${seed}-w${i}`));
    if (world === "space") return [];
    return [0, 1, 2, 3].map((i) => hillShape(18, -0.1 - i * 0.65, 0.35 - i * 0.04, 1.6 + i * 0.5, `${seed}-h${i}`));
  }, [world, seed, city]);

  const sun = useMemo(() => new THREE.Shape().absarc(0, 0, 0.85, 0, Math.PI * 2, false), []);
  const sky = world === "space" ? shade(c.bg, "#000000", 0.55) : s.three.background;
  const night = isDarkPaper(s) || (luminance(sky) ?? 1) < 0.3;
  const win = night ? c.accent : c.accent3; // lit window color
  const back = <mesh position={[0, 0, -6]} receiveShadow><planeGeometry args={[40, 40]} /><meshStandardMaterial color={sky} roughness={1} /></mesh>;

  if (world === "space") {
    return (
      <>
        {back}
        {Array.from({ length: 22 }, (_, i) => (
          <IconMesh
            key={i}
            name="star"
            colors={{ ...iconColors, main: i % 3 ? c.paper : c.accent3 }}
            size={0.14 + random(`${seed}-ss${i}`) * 0.16}
            position={[(random(`${seed}-sx${i}`) - 0.5) * 9, (random(`${seed}-sy${i}`) - 0.5) * 12, -5 + random(`${seed}-sz${i}`) * 2]}
            rotation={[0, 0, f * 0.01 * (i % 2 ? 1 : -1)]}
          />
        ))}
        <IconMesh name="planet" colors={{ ...iconColors, main: c.accent2 }} size={2.4} position={[1.3, 2.2, -4]} rotation={[0.1, -0.2, 0.2 + f * 0.002]} />
        <IconMesh name="globe" colors={iconColors} size={1.2} position={[-1.5, -2.6, -3]} rotation={[0, 0, f * 0.004]} />
      </>
    );
  }

  const layerColors =
    world === "ocean"
      ? [shade(c.accent2, "#ffffff", 0.45), shade(c.accent2, "#ffffff", 0.2), c.accent2, shade(c.accent2, "#000000", 0.25)]
      : world === "city"
        ? [shade(c.paper2, sky, 0.6), shade(c.paper2, sky, 0.3), night ? shade(c.paper2, "#ffffff", 0.08) : shade(c.paper2, "#000000", 0.12)]
        : [shade(c.paper2, c.bg, 0.3), shade(c.accent2, c.paper2, 0.55), shade(c.accent2, c.paper2, 0.25), c.accent2];

  return (
    <>
      {back}
      <Sheet shape={sun} color={night ? c.ink : c.accent3} position={[1.1, 2.4, -5.8]} />
      {world !== "city" &&
        [0, 1].map((i) => (
          <IconMesh
            key={i}
            name="cloud"
            colors={iconColors}
            size={1.6 - i * 0.3}
            position={[(i ? 1.7 : -1.4) + Math.sin(f / 60 + i) * 0.25, 1.6 - i * 0.7, -4.5 + i]}
          />
        ))}
      {shapes.map((sh, i) => {
        const z = -4 + i * 1.3;
        const sway = world === "ocean" ? Math.sin(f / 14 + i * 1.3) * 0.18 : 0;
        return <Sheet key={i} shape={sh} color={layerColors[i]} position={[sway, 0, z]} />;
      })}
      {world === "hills" &&
        [
          [-1.6, -0.75, -2.6, 0.9],
          [1.5, -1.15, -1.4, 1.1],
          [-0.9, -1.9, -0.05, 0.8],
        ].map(([x, y, z, sz], i) => <IconMesh key={i} name="tree" colors={iconColors} size={sz} position={[x, y + sz * 0.4, z + 0.1]} />)}
      {world === "city" &&
        city[2].buildings
          .filter((b) => Math.abs(b.x + b.w / 2) < 3)
          .flatMap((b, bi) => {
            const cols = b.w > 0.75 ? 3 : 2;
            const rows = Math.min(6, Math.floor((b.top + 2.6) / 0.42));
            return Array.from({ length: cols * rows }, (_, i) => {
              const lit = random(`${seed}-lit${bi}-${i}`) > (night ? 0.35 : 0.6);
              const col = i % cols;
              const row = Math.floor(i / cols);
              return (
                <mesh key={`${bi}-${i}`} position={[b.x + ((col + 0.5) / cols) * b.w, b.top - 0.32 - row * 0.42, -1.33]} castShadow>
                  <boxGeometry args={[0.13, 0.2, 0.02]} />
                  <meshStandardMaterial color={lit ? win : shade(c.paper2, "#000000", 0.4)} emissive={lit ? win : "#000000"} emissiveIntensity={lit && night ? 0.7 : 0.15} />
                </mesh>
              );
            });
          })}
      {world === "ocean" && (
        <IconMesh name="boat" colors={iconColors} size={1.3} position={[-1.1, -1.05 + Math.sin(f / 12) * 0.06, -1.4]} rotation={[0, 0, Math.sin(f / 15) * 0.08]} />
      )}
    </>
  );
};

export const Diorama3D: React.FC<ElementComponentProps<ElementProps<"diorama-3d">>> = ({ p, t, box, seed }) => {
  const s = useStyle();
  const { scene } = useScene();
  const f = useSteppedSceneFrame();
  const pop = usePop();
  const cam = cameraFor(p.camera, f / scene.durationInFrames);
  const colors = useIconColors(p.heroColor);
  const k = pop(t - 8, { damping: 9 });
  return (
    <Stage width={box.w} height={box.h} style={s} camera={cam}>
      <World world={p.world} s={s} f={f} seed={seed} />
      {p.hero && (
        <IconMesh
          name={p.hero}
          colors={colors}
          size={1.5}
          position={[0, -0.55 + Math.sin(f / 16) * 0.08 + (1 - k) * -3, 1.2]}
          rotation={[0, Math.sin(f / 22) * 0.35, Math.sin(f / 30) * 0.05]}
          scale={Math.max(0.001, k)}
        />
      )}
    </Stage>
  );
};

export const Object3D: React.FC<ElementComponentProps<ElementProps<"object-3d">>> = ({ p, t, box }) => {
  const s = useStyle();
  const f = useSteppedSceneFrame();
  const pop = usePop();
  const colors = useIconColors(p.color);
  const k = pop(t, { damping: 8 });
  const none = p.backdrop === "none";
  const backdrop = none ? "transparent" : (s.colors[p.backdrop as keyof typeof s.colors] ?? p.backdrop);
  let rot: Vec3 = [0, 0, 0];
  let y = 0;
  if (p.motion === "swing") rot = [Math.sin(t / 26) * 0.12, Math.sin(t / 18) * 0.55, Math.sin(t / 30) * 0.05];
  if (p.motion === "turn") rot = [0.08, t * 0.045, 0];
  if (p.motion === "float") {
    rot = [Math.sin(t / 24) * 0.15, Math.sin(t / 30) * 0.3, Math.sin(t / 20) * 0.08];
    y = Math.sin(t / 16) * 0.18;
  }
  if (p.motion === "flip") rot = [0, interpolate(t, [0, 18], [Math.PI * 2, 0], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) }), 0];
  const aspect = box.w / box.h;
  return (
    <Stage width={box.w} height={box.h} style={s} background={backdrop} camera={{ position: [0, 0.2, 9 - f * 0.002], lookAt: [0, 0, 0], fov: aspect < 0.8 ? 32 : 24 }}>
      <mesh position={[0, 0, -1.2]} receiveShadow>
        <planeGeometry args={[30, 30]} />
        {none ? <shadowMaterial opacity={0.28} /> : <meshStandardMaterial color={backdrop} roughness={1} />}
      </mesh>
      <IconMesh name={p.icon} colors={colors} size={2.6 * p.scale} position={[0, y + (1 - k) * -0.6, 0]} rotation={[rot[0], rot[1] + (1 - k) * 1.2, rot[2]]} scale={Math.max(0.001, k)} gap={0.1} />
    </Stage>
  );
};
