"use client";

import { useCallback, useEffect, useState } from "react";
import { AppSettings, QualityLevel } from "@/lib/types";

const SETTINGS_KEY = "quintech_ai_settings_v1";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "cosmic",
  quality3D: "high",
  fontSize: "standard",
  autoSpeak: false,
  show3DInChat: true,
};

function readInitialSettings(recommendedQuality: QualityLevel): AppSettings {
  if (typeof window === "undefined") {
    return { ...DEFAULT_SETTINGS, quality3D: recommendedQuality };
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch {
    // ignore storage read errors
  }
  return { ...DEFAULT_SETTINGS, quality3D: recommendedQuality };
}

export function useSettings(recommendedQuality: QualityLevel) {
  const [settings, setSettings] = useState<AppSettings>(() =>
    readInitialSettings(recommendedQuality)
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage write errors
    }
    document.documentElement.setAttribute("data-theme", settings.theme);
    document.documentElement.setAttribute("data-font-size", settings.fontSize);
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === "cosmic" ? "aurora" : "cosmic",
    }));
  }, []);

  return { settings, updateSettings, toggleTheme };
}
