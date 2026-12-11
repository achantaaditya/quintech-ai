"use client";

import { AIStatus, AppView, ThemeMode } from "@/lib/types";
import { cn } from "@/lib/utils";

interface CosmicFallback2DProps {
  view: AppView;
  aiStatus: AIStatus;
  theme: ThemeMode;
  showInChat: boolean;
}

export function CosmicFallback2D({
  view,
  aiStatus,
  theme,
  showInChat,
}: CosmicFallback2DProps) {
  const isAurora = theme === "aurora";

  return (
    <div
      aria-hidden="true"
      className={cn(
        "fixed inset-0 pointer-events-none overflow-hidden transition-colors duration-700",
        isAurora
          ? "bg-gradient-to-br from-indigo-50 via-sky-50 to-violet-100"
          : "bg-[#040611]"
      )}
    >
      {/* Nebula Glow Layers */}
      <div
        className={cn(
          "absolute -top-1/4 -left-1/4 w-[70vw] h-[70vw] rounded-full blur-[120px] opacity-40",
          isAurora
            ? "bg-gradient-to-tr from-violet-300/60 via-cyan-200/50 to-amber-200/30"
            : "bg-gradient-to-tr from-violet-700/40 via-indigo-900/30 to-cyan-600/20"
        )}
      />
      <div
        className={cn(
          "absolute -bottom-1/4 -right-1/4 w-[65vw] h-[65vw] rounded-full blur-[130px] opacity-35",
          isAurora
            ? "bg-gradient-to-tl from-cyan-300/50 via-indigo-200/40 to-amber-100/30"
            : "bg-gradient-to-tl from-cyan-600/30 via-violet-800/30 to-amber-500/10"
        )}
      />

      {/* Reactive 2D Core Orb */}
      {(view === "hero" || showInChat) && (
        <div
          className={cn(
            "absolute transition-all duration-700 flex items-center justify-center",
            view === "hero"
              ? "top-[38%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-56 h-56"
              : "top-24 right-12 w-32 h-32 opacity-70"
          )}
        >
          <div
            className={cn(
              "w-full h-full rounded-full blur-xl transition-all duration-500",
              aiStatus === "thinking"
                ? "bg-gradient-to-tr from-violet-500 via-amber-400 to-fuchsia-500 scale-110 opacity-75"
                : aiStatus === "streaming"
                ? "bg-gradient-to-tr from-cyan-400 via-violet-500 to-sky-300 scale-105 opacity-70"
                : "bg-gradient-to-tr from-violet-600 via-indigo-500 to-cyan-400 opacity-50"
            )}
          />
          <div
            className={cn(
              "absolute inset-4 rounded-full border",
              isAurora ? "border-violet-500/30" : "border-cyan-300/30"
            )}
          />
        </div>
      )}
    </div>
  );
}
