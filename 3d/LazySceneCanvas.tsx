"use client";

import dynamic from "next/dynamic";
import { CosmicFallback2D } from "./CosmicFallback2D";
import { AIStatus, AppView, QualityLevel, ThemeMode } from "@/lib/types";

interface LazySceneCanvasProps {
  view: AppView;
  aiStatus: AIStatus;
  quality: QualityLevel;
  theme: ThemeMode;
  showInChat: boolean;
  prefersReducedMotion: boolean;
}

const SceneCanvasDynamic = dynamic(
  () => import("./SceneCanvas").then((mod) => mod.SceneCanvas),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 bg-[#040611]"
      />
    ),
  }
);

export function LazySceneCanvas(props: LazySceneCanvasProps) {
  if (props.prefersReducedMotion) {
    return (
      <CosmicFallback2D
        view={props.view}
        aiStatus={props.aiStatus}
        theme={props.theme}
        showInChat={props.showInChat}
      />
    );
  }
  return <SceneCanvasDynamic {...props} />;
}
