"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Cpu,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Zap,
} from "lucide-react";
import { ThemeMode } from "@/lib/types";

interface HeroLandingProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onEnterChat: (initialPrompt?: string) => void;
  onOpenAuth: () => void;
  isGuest: boolean;
  userName?: string;
}

export function HeroLanding({
  theme,
  onToggleTheme,
  onEnterChat,
  onOpenAuth,
  isGuest,
  userName,
}: HeroLandingProps) {
  const [heroPrompt, setHeroPrompt] = useState("");

  const handleLaunchWithPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    onEnterChat(heroPrompt.trim() || undefined);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.04 }}
      transition={{ duration: 0.55, ease: "easeOut" }}
      className="relative z-10 flex min-h-screen flex-col justify-between px-4 sm:px-8 py-5"
    >
      {/* Top Bar */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-400/40 bg-gradient-to-br from-violet-600/40 to-cyan-500/30 shadow-[0_0_24px_-4px_rgba(139,92,246,0.7)]">
            <Sparkles className="h-4 w-4 text-amber-300" />
          </div>
          <div>
            <span className="font-display text-sm font-semibold tracking-[0.22em]">
              QUINTECH
            </span>
            <p className="text-[10px] uppercase tracking-[0.18em] text-[var(--text-secondary)]">
              Technologies
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle cosmic or aurora theme"
            className="glass-panel inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[var(--text-primary)] transition hover:border-cyan-400/50 cursor-pointer"
          >
            {theme === "cosmic" ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden sm:inline">Aurora</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-indigo-600" />
                <span className="hidden sm:inline">Cosmic</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenAuth}
            className="glass-panel inline-flex h-9 items-center rounded-xl px-3.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-violet-400/60 cursor-pointer"
          >
            {isGuest ? "Sign In" : userName || "Account"}
          </button>

          <button
            type="button"
            onClick={() => onEnterChat()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 px-4 text-xs font-semibold text-white shadow-[0_0_28px_-4px_rgba(139,92,246,0.8)] transition hover:brightness-110 cursor-pointer"
          >
            <span>Open Chat</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Spacer leaving center open for the 3D AI Core & 3D QUINTECH AI logo */}
      <div className="pointer-events-none flex-1 min-h-[260px] sm:min-h-[320px]" />

      {/* Lower Hero Console */}
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, delay: 0.15 }}
        className="mx-auto w-full max-w-2xl pb-4 text-center"
      >
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-[var(--accent-amber-bg)] px-3.5 py-1 text-[11px] font-medium tracking-wider uppercase text-[var(--accent-amber)]">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-ping" />
          <span>Living Cosmic Intelligence</span>
        </div>

        <h1 className="sr-only">QUINTECH AI by Quintech Technologies</h1>
        <p className="mx-auto max-w-xl text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
          Converse with a luminous intelligence forged in royal violet, electric cyan, and starlight. Built by{" "}
          <span className="font-semibold text-[var(--text-primary)]">
            Quintech Technologies
          </span>
          .
        </p>

        {/* Instant Prompt Launcher */}
        <form
          onSubmit={handleLaunchWithPrompt}
          className="mt-6 glass-panel-elevated flex items-center gap-2 rounded-2xl p-2 transition focus-within:ring-2 focus-within:ring-cyan-400/70"
        >
          <input
            type="text"
            value={heroPrompt}
            onChange={(e) => setHeroPrompt(e.target.value)}
            placeholder="Ask the Quintech Core anything, or press Enter…"
            aria-label="Ask Quintech AI"
            className="flex-1 bg-transparent px-3 py-2 text-sm sm:text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[0_0_28px_-4px_rgba(6,182,212,0.75)] transition hover:brightness-110 active:scale-95 cursor-pointer"
          >
            <span>{heroPrompt.trim() ? "Ignite" : "Enter Workspace"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {/* Feature Highlights */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5 sm:gap-4 text-xs text-[var(--text-secondary)]">
          <span className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-1.5">
            <Cpu className="h-3.5 w-3.5 text-violet-400" />
            Reactive 3D Core
          </span>
          <span className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-1.5">
            <Zap className="h-3.5 w-3.5 text-cyan-400" />
            Gemini · Claude · OpenAI Ready
          </span>
          <span className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
            Cloud &amp; Guest Persistence
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
}
