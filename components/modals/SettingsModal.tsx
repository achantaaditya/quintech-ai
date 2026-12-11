"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Monitor,
  Moon,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import {
  AppSettings,
  FontSizeOption,
  QualityLevel,
  ThemeMode,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onClearHistory: () => void;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  onClearHistory,
}: SettingsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-modal-title"
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22 }}
            className="glass-panel-elevated relative z-10 w-full max-w-lg rounded-3xl p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <Sliders className="h-5 w-5 text-cyan-400" />
                <h2
                  id="settings-modal-title"
                  className="font-display text-lg font-semibold tracking-wider"
                >
                  Cosmic Preferences
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5">
              {/* Theme Mode */}
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Visual Atmosphere
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: "cosmic", label: "Cosmic Dark", icon: Moon },
                      { id: "aurora", label: "Aurora Light", icon: Sun },
                    ] as Array<{
                      id: ThemeMode;
                      label: string;
                      icon: typeof Moon;
                    }>
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdateSettings({ theme: id })}
                      className={cn(
                        "flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition cursor-pointer",
                        settings.theme === id
                          ? "border-cyan-400/70 bg-violet-500/20 text-[var(--text-primary)]"
                          : "border-[var(--glass-border)] hover:bg-white/[0.05] text-[var(--text-secondary)]"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 3D Quality */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  <Monitor className="h-3.5 w-3.5 text-violet-400" />
                  <span>3D Engine Quality</span>
                </label>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(["low", "medium", "high"] as QualityLevel[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onUpdateSettings({ quality3D: q })}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-xs font-medium capitalize transition cursor-pointer",
                        settings.quality3D === q
                          ? "border-violet-400/70 bg-violet-500/20 text-[var(--text-primary)]"
                          : "border-[var(--glass-border)] hover:bg-white/[0.05] text-[var(--text-secondary)]"
                      )}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              {/* Font Size */}
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Conversation Typography
                </label>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(["compact", "standard", "large"] as FontSizeOption[]).map(
                    (size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => onUpdateSettings({ fontSize: size })}
                        className={cn(
                          "rounded-xl border px-3 py-2 text-xs font-medium capitalize transition cursor-pointer",
                          settings.fontSize === size
                            ? "border-cyan-400/70 bg-cyan-500/20 text-[var(--text-primary)]"
                            : "border-[var(--glass-border)] hover:bg-white/[0.05] text-[var(--text-secondary)]"
                        )}
                      >
                        {size}
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-2.5">
                <label className="flex items-center justify-between rounded-xl border border-[var(--glass-border)] px-3.5 py-2.5 cursor-pointer">
                  <span className="flex items-center gap-2 text-xs font-medium">
                    <Sparkles className="h-4 w-4 text-violet-400" />
                    Show 3D AI Core inside chat workspace
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.show3DInChat}
                    onChange={(e) =>
                      onUpdateSettings({ show3DInChat: e.target.checked })
                    }
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>

                <label className="flex items-center justify-between rounded-xl border border-[var(--glass-border)] px-3.5 py-2.5 cursor-pointer">
                  <span className="flex items-center gap-2 text-xs font-medium">
                    <Volume2 className="h-4 w-4 text-cyan-400" />
                    Auto-speak replies (Text-to-Speech)
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.autoSpeak}
                    onChange={(e) =>
                      onUpdateSettings({ autoSpeak: e.target.checked })
                    }
                    className="h-4 w-4 accent-cyan-500"
                  />
                </label>
              </div>

              {/* Clear History */}
              <div className="border-t border-[var(--glass-border)] pt-4">
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Clear Conversation History</span>
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3">
                    <div className="flex items-center gap-2 text-xs text-rose-200">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                      <span>Permanently delete all conversations?</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="rounded-lg px-2.5 py-1 text-xs hover:bg-white/10"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClearHistory();
                          setConfirmClear(false);
                          onClose();
                        }}
                        className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
