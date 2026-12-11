"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { QualityLevel, ThemeMode } from "@/lib/types";

interface CosmicStarfieldProps {
  quality: QualityLevel;
  theme: ThemeMode;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
}

const STAR_COUNTS: Record<QualityLevel, number> = {
  low: 420,
  medium: 1100,
  high: 2200,
};

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createStarSpriteTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
  gradient.addColorStop(0.2, "rgba(235, 245, 255, 0.85)");
  gradient.addColorStop(0.55, "rgba(139, 92, 246, 0.22)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export function CosmicStarfield({
  quality,
  theme,
  pointerRef,
}: CosmicStarfieldProps) {
  const starsRef = useRef<THREE.Points>(null);
  const dustRef = useRef<THREE.Points>(null);
  const count = STAR_COUNTS[quality];

  const starTexture = useMemo(() => createStarSpriteTexture(), []);

  const { positions, colors } = useMemo(() => {
    const rand = seededRandom(count * 7919 + (theme === "aurora" ? 2 : 1));
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);

    const paletteCosmic = [
      new THREE.Color("#e2e8f0"),
      new THREE.Color("#a78bfa"),
      new THREE.Color("#38bdf8"),
      new THREE.Color("#fbbf24"),
    ];
    const paletteAurora = [
      new THREE.Color("#6366f1"),
      new THREE.Color("#0ea5e9"),
      new THREE.Color("#8b5cf6"),
      new THREE.Color("#f59e0b"),
    ];
    const palette = theme === "aurora" ? paletteAurora : paletteCosmic;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const radius = 10 + rand() * 44;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);

      pos[i3] = radius * Math.sin(phi) * Math.cos(theta);
      pos[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      pos[i3 + 2] = -Math.abs(radius * Math.cos(phi)) - 2;

      const c = palette[i % palette.length];
      col[i3] = c.r;
      col[i3 + 1] = c.g;
      col[i3 + 2] = c.b;
    }

    return { positions: pos, colors: col };
  }, [count, theme]);

  const dustPositions = useMemo(() => {
    const rand = seededRandom(count * 3571 + 99);
    const dustCount = Math.floor(count * 0.25);
    const pos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const i3 = i * 3;
      pos[i3] = (rand() - 0.5) * 18;
      pos[i3 + 1] = (rand() - 0.5) * 12;
      pos[i3 + 2] = (rand() - 0.5) * 10 - 2;
    }
    return pos;
  }, [count]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    if (starsRef.current) {
      starsRef.current.rotation.y += delta * 0.012;
      starsRef.current.rotation.x = THREE.MathUtils.lerp(
        starsRef.current.rotation.x,
        pointerRef.current.y * 0.06,
        0.04
      );
      starsRef.current.rotation.z = THREE.MathUtils.lerp(
        starsRef.current.rotation.z,
        -pointerRef.current.x * 0.05,
        0.04
      );
    }

    if (dustRef.current) {
      dustRef.current.rotation.y = -t * 0.025;
      dustRef.current.position.x = THREE.MathUtils.lerp(
        dustRef.current.position.x,
        pointerRef.current.x * 0.35,
        0.03
      );
    }
  });

  return (
    <group>
      <points ref={starsRef} key={`stars-${count}-${theme}`}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={theme === "aurora" ? 0.16 : 0.18}
          map={starTexture ?? undefined}
          vertexColors
          transparent
          opacity={theme === "aurora" ? 0.55 : 0.9}
          depthWrite={false}
          blending={theme === "aurora" ? THREE.NormalBlending : THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>

      <points ref={dustRef} key={`dust-${count}`}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[dustPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.075}
          map={starTexture ?? undefined}
          color={theme === "aurora" ? "#7c3aed" : "#38bdf8"}
          transparent
          opacity={theme === "aurora" ? 0.28 : 0.45}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>
    </group>
  );
}
