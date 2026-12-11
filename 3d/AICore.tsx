"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { AIStatus, AppView, QualityLevel, ThemeMode } from "@/lib/types";
import {
  auraFragmentShader,
  auraVertexShader,
  coreFragmentShader,
  coreVertexShader,
} from "./shaders/coreShaders";

interface AICoreProps {
  view: AppView;
  aiStatus: AIStatus;
  quality: QualityLevel;
  theme: ThemeMode;
  showInChat: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
}

const ORBIT_PARTICLES: Record<QualityLevel, number> = {
  low: 48,
  medium: 110,
  high: 200,
};

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createGlowSpriteTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.25, "rgba(220, 240, 255, 0.9)");
  grad.addColorStop(0.6, "rgba(139, 92, 246, 0.25)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export function AICore({
  view,
  aiStatus,
  quality,
  theme,
  showInChat,
  pointerRef,
}: AICoreProps) {
  const groupRef = useRef<THREE.Group>(null);
  const coreMatRef = useRef<THREE.ShaderMaterial>(null);
  const auraMatRef = useRef<THREE.ShaderMaterial>(null);
  const cageRef = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const ring3Ref = useRef<THREE.Mesh>(null);
  const orbitRef = useRef<THREE.Points>(null);

  const { viewport } = useThree();
  const isCompactViewport = viewport.width < 8.5;
  const particleTexture = useMemo(() => createGlowSpriteTexture(), []);

  const coreUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uEnergy: { value: 0.2 },
      uRipple: { value: 0.0 },
      uAurora: { value: 0.0 },
      uColorPrimary: { value: new THREE.Color("#7c3aed") },
      uColorSecondary: { value: new THREE.Color("#06b6d4") },
      uColorAccent: { value: new THREE.Color("#f59e0b") },
    }),
    []
  );

  const auraUniforms = useMemo(
    () => ({
      uGlowColor: { value: new THREE.Color("#8b5cf6") },
      uIntensity: { value: 0.65 },
    }),
    []
  );

  const particleCount = ORBIT_PARTICLES[quality];

  const { orbitPositions, orbitSeeds } = useMemo(() => {
    const rand = seededRandom(particleCount * 1301 + 42);
    const pos = new Float32Array(particleCount * 3);
    const seeds = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      const r = 1.45 + rand() * 0.95;
      const angle = rand() * Math.PI * 2;
      const tilt = (rand() - 0.5) * 1.4;
      pos[i3] = Math.cos(angle) * r;
      pos[i3 + 1] = Math.sin(tilt) * 0.7;
      pos[i3 + 2] = Math.sin(angle) * r;

      seeds[i3] = r;
      seeds[i3 + 1] = angle;
      seeds[i3 + 2] = 0.35 + rand() * 0.85;
    }
    return { orbitPositions: pos, orbitSeeds: seeds };
  }, [particleCount]);

  const targetColorPrimary = useMemo(() => new THREE.Color(), []);
  const targetColorSecondary = useMemo(() => new THREE.Color(), []);
  const targetGlowColor = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();

    let targetEnergy = 0.18;
    let targetRipple = 0.0;
    if (aiStatus === "thinking") {
      targetEnergy = 0.92;
      targetRipple = 0.35;
      targetColorPrimary.set("#9333ea");
      targetColorSecondary.set("#f59e0b");
      targetGlowColor.set("#a855f7");
    } else if (aiStatus === "streaming") {
      targetEnergy = 0.68;
      targetRipple = 1.0;
      targetColorPrimary.set("#4f46e5");
      targetColorSecondary.set("#06b6d4");
      targetGlowColor.set("#22d3ee");
    } else {
      targetEnergy = 0.18;
      targetRipple = 0.05;
      targetColorPrimary.set("#7c3aed");
      targetColorSecondary.set("#06b6d4");
      targetGlowColor.set(theme === "aurora" ? "#6366f1" : "#8b5cf6");
    }

    if (coreMatRef.current) {
      const u = coreMatRef.current.uniforms;
      u.uTime.value = t;
      u.uEnergy.value = THREE.MathUtils.lerp(u.uEnergy.value, targetEnergy, 0.06);
      u.uRipple.value = THREE.MathUtils.lerp(u.uRipple.value, targetRipple, 0.08);
      u.uAurora.value = THREE.MathUtils.lerp(
        u.uAurora.value,
        theme === "aurora" ? 1.0 : 0.0,
        0.08
      );
      (u.uColorPrimary.value as THREE.Color).lerp(targetColorPrimary, 0.05);
      (u.uColorSecondary.value as THREE.Color).lerp(targetColorSecondary, 0.05);
    }

    if (auraMatRef.current) {
      const au = auraMatRef.current.uniforms;
      (au.uGlowColor.value as THREE.Color).lerp(targetGlowColor, 0.05);
      au.uIntensity.value = THREE.MathUtils.lerp(
        au.uIntensity.value,
        aiStatus === "idle" ? 0.55 : 0.9,
        0.06
      );
    }

    if (groupRef.current) {
      const isHero = view === "hero";
      const targetPosX = isHero
        ? pointerRef.current.x * 0.22
        : isCompactViewport
        ? 0
        : 3.35 + pointerRef.current.x * 0.12;
      const targetPosY = isHero
        ? 0.25 + Math.sin(t * 1.1) * 0.08 + pointerRef.current.y * 0.18
        : isCompactViewport
        ? 1.55 + Math.sin(t * 0.9) * 0.05
        : 0.95 + Math.sin(t * 0.9) * 0.06 + pointerRef.current.y * 0.1;
      const targetPosZ = isHero ? 0 : isCompactViewport ? -1.8 : -0.6;

      const targetScale = isHero
        ? isCompactViewport
          ? 0.92
          : 1.15
        : showInChat
        ? isCompactViewport
          ? 0.52
          : 0.68
        : 0.001;

      groupRef.current.position.x = THREE.MathUtils.lerp(
        groupRef.current.position.x,
        targetPosX,
        0.06
      );
      groupRef.current.position.y = THREE.MathUtils.lerp(
        groupRef.current.position.y,
        targetPosY,
        0.06
      );
      groupRef.current.position.z = THREE.MathUtils.lerp(
        groupRef.current.position.z,
        targetPosZ,
        0.06
      );

      const s = THREE.MathUtils.lerp(groupRef.current.scale.x, targetScale, 0.07);
      groupRef.current.scale.setScalar(s);
    }

    const rotBoost =
      aiStatus === "thinking" ? 2.4 : aiStatus === "streaming" ? 1.7 : 1.0;

    if (cageRef.current) {
      cageRef.current.rotation.y += delta * 0.22 * rotBoost;
      cageRef.current.rotation.x += delta * 0.14 * rotBoost;
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += delta * 0.32 * rotBoost;
      ring1Ref.current.rotation.x = Math.PI * 0.38 + Math.sin(t * 0.4) * 0.12;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= delta * 0.24 * rotBoost;
      ring2Ref.current.rotation.y = Math.PI * 0.26 + Math.cos(t * 0.35) * 0.14;
    }
    if (ring3Ref.current) {
      ring3Ref.current.rotation.z += delta * 0.18 * rotBoost;
    }

    if (orbitRef.current) {
      const posAttr = orbitRef.current.geometry.attributes
        .position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const pulseExpansion =
        aiStatus === "streaming" ? 0.22 : aiStatus === "thinking" ? 0.1 : 0;

      for (let i = 0; i < particleCount; i++) {
        const i3 = i * 3;
        const baseR = orbitSeeds[i3];
        const baseAngle = orbitSeeds[i3 + 1];
        const speed =
          orbitSeeds[i3 + 2] * (aiStatus === "thinking" ? 1.8 : 0.7);
        const angle = baseAngle + t * speed;
        const r = baseR + Math.sin(t * 2.2 + i) * (0.06 + pulseExpansion);

        arr[i3] = Math.cos(angle) * r;
        arr[i3 + 1] = Math.sin(angle * 0.7 + i) * (0.55 + pulseExpansion);
        arr[i3 + 2] = Math.sin(angle) * r;
      }
      posAttr.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef}>
      <mesh>
        <icosahedronGeometry args={[0.92, quality === "low" ? 3 : 5]} />
        <shaderMaterial
          ref={coreMatRef}
          vertexShader={coreVertexShader}
          fragmentShader={coreFragmentShader}
          uniforms={coreUniforms}
          transparent
        />
      </mesh>

      <mesh scale={1.34}>
        <sphereGeometry args={[1, 32, 32]} />
        <shaderMaterial
          ref={auraMatRef}
          vertexShader={auraVertexShader}
          fragmentShader={auraFragmentShader}
          uniforms={auraUniforms}
          transparent
          depthWrite={false}
          side={THREE.BackSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      <mesh ref={cageRef} scale={1.12}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial
          color={aiStatus === "thinking" ? "#fbbf24" : "#38bdf8"}
          wireframe
          transparent
          opacity={aiStatus === "idle" ? 0.22 : 0.42}
        />
      </mesh>

      <mesh ref={ring1Ref}>
        <torusGeometry args={[1.48, 0.012, 12, 96]} />
        <meshBasicMaterial color="#a78bfa" transparent opacity={0.55} />
      </mesh>

      <mesh ref={ring2Ref}>
        <torusGeometry args={[1.72, 0.009, 12, 96]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.45} />
      </mesh>

      <mesh ref={ring3Ref} rotation={[Math.PI * 0.48, Math.PI * 0.15, 0]}>
        <torusGeometry args={[1.95, 0.007, 10, 96]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.32} />
      </mesh>

      <points ref={orbitRef} key={`orbit-${particleCount}`}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[orbitPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.11}
          map={particleTexture ?? undefined}
          color={
            aiStatus === "streaming"
              ? "#22d3ee"
              : aiStatus === "thinking"
              ? "#fbbf24"
              : "#c4b5fd"
          }
          transparent
          opacity={0.85}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          sizeAttenuation
        />
      </points>
    </group>
  );
}
