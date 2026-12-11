"use client";

import { useSyncExternalStore } from "react";
import { QualityLevel } from "@/lib/types";

function subscribeReducedMotion(callback: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

function subscribeNoop() {
  return () => {};
}

function getQualitySnapshot(): QualityLevel {
  const cores = navigator.hardwareConcurrency ?? 8;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (cores <= 2 || mem <= 2) return "low";
  if (cores <= 4 || mem <= 4) return "medium";
  return "high";
}

function getQualityServerSnapshot(): QualityLevel {
  return "high";
}

export function useDeviceTier() {
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const recommendedQuality = useSyncExternalStore(
    subscribeNoop,
    getQualitySnapshot,
    getQualityServerSnapshot
  );

  return { prefersReducedMotion, recommendedQuality };
}
