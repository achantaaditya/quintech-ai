"use client";

import React, { Component, Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { AIStatus, AppView, QualityLevel, ThemeMode } from "@/lib/types";
import { AICore } from "./AICore";
import { CosmicStarfield } from "./CosmicStarfield";
import { HeroLogo3D } from "./HeroLogo3D";
import { CosmicFallback2D } from "./CosmicFallback2D";

interface SceneCanvasProps {
  view: AppView;
  aiStatus: AIStatus;
  quality: QualityLevel;
  theme: ThemeMode;
  showInChat: boolean;
  prefersReducedMotion: boolean;
}

class WebGLErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function CameraRig({
  view,
  pointerRef,
}: {
  view: AppView;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
}) {
  const targetVec = useRef(new THREE.Vector3(0, 0.35, 6.4));
  const lookAtVec = useRef(new THREE.Vector3(0, 0.3, 0));

  useFrame(({ camera }) => {
    const isHero = view === "hero";

    // Cinematic fly-through between Hero framing and Chat framing
    targetVec.current.set(
      isHero ? pointerRef.current.x * 0.35 : 0.4 + pointerRef.current.x * 0.15,
      isHero ? 0.35 + pointerRef.current.y * 0.25 : 0.25 + pointerRef.current.y * 0.12,
      isHero ? 6.4 : 7.8
    );

    lookAtVec.current.set(
      isHero ? 0 : 0.75,
      isHero ? 0.45 : 0.35,
      0
    );

    camera.position.lerp(targetVec.current, 0.055);
    camera.lookAt(lookAtVec.current);
  });

  return null;
}

const DPR_CAPS: Record<QualityLevel, [number, number]> = {
  low: [1, 1],
  medium: [1, 1.5],
  high: [1, 2],
};

function canUseWebGL(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

export function SceneCanvas({
  view,
  aiStatus,
  quality,
  theme,
  showInChat,
  prefersReducedMotion,
}: SceneCanvasProps) {
  const pointerRef = useRef({ x: 0, y: 0 });
  const [webglReady] = useState(() => canUseWebGL());
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerRef.current.y = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, []);

  const fallback = (
    <CosmicFallback2D
      view={view}
      aiStatus={aiStatus}
      theme={theme}
      showInChat={showInChat}
    />
  );

  if (prefersReducedMotion || !webglReady || contextLost) {
    return fallback;
  }

  return (
    <WebGLErrorBoundary fallback={fallback}>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none"
      >
        {/* Subtle CSS nebula backdrop behind transparent WebGL canvas */}
        <div
          className={
            theme === "aurora"
              ? "absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(139,92,246,0.16),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(6,182,212,0.16),_transparent_55%),linear-gradient(135deg,#f8faff_0%,#eef2ff_50%,#f0f9ff_100%)]"
              : "absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(109,40,217,0.22),_transparent_50%),radial-gradient(ellipse_at_bottom_right,_rgba(6,182,212,0.15),_transparent_50%),radial-gradient(circle_at_center,_rgba(30,27,75,0.4)_0%,_#03050d_75%)]"
          }
        />

        <Canvas
          dpr={DPR_CAPS[quality]}
          camera={{ position: [0, 0.35, 6.4], fov: 46, near: 0.1, far: 120 }}
          gl={{
            antialias: quality !== "low",
            alpha: true,
            powerPreference: "high-performance",
          }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener("webglcontextlost", (e) => {
              e.preventDefault();
              setContextLost(true);
            });
          }}
        >
          <ambientLight intensity={theme === "aurora" ? 0.95 : 0.65} />
          <pointLight position={[5, 5, 6]} intensity={1.8} color="#a78bfa" />
          <pointLight position={[-5, -3, 4]} intensity={1.4} color="#22d3ee" />
          <pointLight position={[0, -5, -2]} intensity={0.8} color="#f59e0b" />

          <CameraRig view={view} pointerRef={pointerRef} />

          <Suspense fallback={null}>
            <CosmicStarfield
              quality={quality}
              theme={theme}
              pointerRef={pointerRef}
            />
            <AICore
              view={view}
              aiStatus={aiStatus}
              quality={quality}
              theme={theme}
              showInChat={showInChat}
              pointerRef={pointerRef}
            />
            <HeroLogo3D
              view={view}
              theme={theme}
              pointerRef={pointerRef}
            />
          </Suspense>
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
