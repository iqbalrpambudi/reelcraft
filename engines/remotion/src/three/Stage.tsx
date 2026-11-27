import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import React, { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { ICONS, type IconColors, type Role } from "../paper/icons";
import type { StylePreset } from "../styles/presets";
import { paperMaterial, piecePoints, SHEET, shapeFromPoints } from "./paper3d";

type Vec3 = [number, number, number];

const CameraRig: React.FC<{ position: Vec3; lookAt: Vec3 }> = ({ position, lookAt }) => {
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    camera.position.set(...position);
    camera.lookAt(...lookAt);
    camera.updateProjectionMatrix();
  }, [camera, position, lookAt]);
  return null;
};

/**
 * Lit, shadowed three.js stage for paper scenes. All animation must come from
 * props computed from the Remotion frame — never from useFrame — so renders are deterministic.
 */
export const Stage: React.FC<{
  width: number;
  height: number;
  style: StylePreset;
  camera: { position: Vec3; lookAt?: Vec3; fov?: number; far?: number };
  background?: string;
  /** Key light position and half-size of its shadow box (big worlds need a bigger box). */
  light?: Vec3;
  shadowRange?: number;
  children: React.ReactNode;
}> = ({ width, height, style, camera, background, light = [3.5, 5, 8], shadowRange = 9, children }) => {
  const bg = background ?? style.three.background;
  const transparent = bg === "transparent";
  const lookAt = camera.lookAt ?? [0, 0, 0];
  return (
    <ThreeCanvas
      width={width}
      height={height}
      shadows
      gl={{ antialias: true, preserveDrawingBuffer: true, alpha: true }}
      camera={{ fov: camera.fov ?? 32, position: camera.position, near: 0.1, far: camera.far ?? 100 }}
    >
      {!transparent && <color attach="background" args={[bg]} />}
      {style.three.fog && !transparent && <fog attach="fog" args={[bg, 9, 20]} />}
      <ambientLight intensity={style.three.ambient} />
      <hemisphereLight args={["#ffffff", transparent ? style.colors.bg : bg, 0.35]} />
      <directionalLight
        position={light}
        intensity={style.three.key}
        color={style.three.keyColor}
        castShadow
        shadow-mapSize={shadowRange > 9 ? [4096, 4096] : [2048, 2048]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
        shadow-camera-left={-shadowRange}
        shadow-camera-right={shadowRange}
        shadow-camera-top={shadowRange}
        shadow-camera-bottom={-shadowRange}
        shadow-camera-near={0.5}
        shadow-camera-far={Math.max(40, shadowRange * 4)}
      />
      <CameraRig position={camera.position} lookAt={lookAt} />
      {children}
    </ThreeCanvas>
  );
};

/** One flat paper piece. */
export const Sheet: React.FC<{ shape: THREE.Shape; color: string; position?: Vec3; rotation?: Vec3; scale?: number }> = ({
  shape,
  color,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const geo = useMemo(() => new THREE.ExtrudeGeometry(shape, SHEET), [shape]);
  return <mesh geometry={geo} material={paperMaterial(color)} position={position} rotation={rotation} scale={scale} castShadow receiveShadow />;
};

/** An icon from the paper icon library as a stack of extruded paper layers. `size` is world units. */
export const IconMesh: React.FC<{
  name: string;
  colors: IconColors;
  size?: number;
  gap?: number;
  position?: Vec3;
  rotation?: Vec3;
  scale?: number;
}> = ({ name, colors, size = 2, gap = 0.075, position = [0, 0, 0], rotation = [0, 0, 0], scale = 1 }) => {
  const pieces = ICONS[name] ?? ICONS.star;
  const unit = size / 100;
  const geos = useMemo(() => pieces.map((p) => new THREE.ExtrudeGeometry(shapeFromPoints(piecePoints(p), unit), SHEET)), [pieces, unit]);
  const center = ((pieces.length - 1) * gap) / 2;
  return (
    <group position={position} rotation={rotation} scale={scale}>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} material={paperMaterial(colors[pieces[i].c as Role])} position={[0, 0, i * gap - center]} castShadow receiveShadow />
      ))}
    </group>
  );
};
