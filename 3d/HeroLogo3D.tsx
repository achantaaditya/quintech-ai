"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Float, Text } from "@react-three/drei";
import * as THREE from "three";
import { AppView, ThemeMode } from "@/lib/types";

interface HeroLogo3DProps {
  view: AppView;
  theme: ThemeMode;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
}

export function HeroLogo3D({ view, theme, pointerRef }: HeroLogo3DProps) {
  const groupRef = useRef<THREE.Group>(null);
  const { viewport } = useThree();
  const isCompact = viewport.width < 8.5;

  useFrame(() => {
    if (!groupRef.current) return;
    const isHero = view === "hero";
    const targetScale = isHero ? 1 : 0.001;
    const targetY = isHero ? (isCompact ? 2.15 : 2.32) : 4.2;

    groupRef.current.scale.setScalar(
      THREE.MathUtils.lerp(groupRef.current.scale.x, targetScale, 0.08)
    );
    groupRef.current.position.y = THREE.MathUtils.lerp(
      groupRef.current.position.y,
      targetY,
      0.08
    );
    groupRef.current.rotation.y = THREE.MathUtils.lerp(
      groupRef.current.rotation.y,
      pointerRef.current.x * 0.14,
      0.06
    );
    groupRef.current.rotation.x = THREE.MathUtils.lerp(
      groupRef.current.rotation.x,
      -pointerRef.current.y * 0.08,
      0.06
    );
  });

  return (
    <group ref={groupRef} position={[0, 2.32, 0.15]}>
      <Float speed={1.5} rotationIntensity={0.08} floatIntensity={0.18}>
        <Text
          font="/fonts/Cinzel.ttf"
          fontSize={isCompact ? 0.38 : 0.62}
          letterSpacing={0.18}
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.012}
          outlineColor={theme === "aurora" ? "#4f46e5" : "#22d3ee"}
          outlineOpacity={0.35}
        >
          QUINTECH AI
          <meshStandardMaterial
            color={theme === "aurora" ? "#1e1b4b" : "#f8fafc"}
            emissive={theme === "aurora" ? "#6366f1" : "#8b5cf6"}
            emissiveIntensity={theme === "aurora" ? 0.35 : 0.85}
            metalness={0.65}
            roughness={0.2}
          />
        </Text>
      </Float>
    </group>
  );
}
