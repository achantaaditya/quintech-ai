"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Sparkles } from "lucide-react";
import { CosmicFallback2D } from "@/3d/CosmicFallback2D";

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <div className="relative min-h-screen flex flex-col justify-between px-4 py-6 sm:px-8">
      <CosmicFallback2D
        view="hero"
        aiStatus="idle"
        theme="cosmic"
        showInChat={false}
      />

      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 rounded-xl px-2 py-1 transition hover:bg-white/5"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-400/40 bg-gradient-to-br from-violet-600/40 to-cyan-500/30 shadow-[0_0_24px_-4px_rgba(139,92,246,0.7)]">
            <Sparkles className="h-4 w-4 text-amber-300" />
          </div>
          <div>
            <span className="font-display text-sm font-semibold tracking-[0.22em]">
              QUINTECH AI
            </span>
            <p className="text-[10px] uppercase tracking-[0.18em] text-[var(--text-secondary)]">
              Technologies
            </p>
          </div>
        </Link>

        <Link
          href="/"
          className="glass-panel inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-cyan-400/50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Hero</span>
        </Link>
      </header>

      <main className="relative z-10 mx-auto my-8 w-full max-w-md">
        <div className="glass-panel-elevated rounded-3xl p-6 sm:p-8 shadow-2xl">
          <div className="mb-6 text-center">
            <h1 className="font-display text-2xl font-semibold tracking-wider cosmic-heading-gradient">
              {title}
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)]">
              {subtitle}
            </p>
          </div>

          {children}
        </div>
      </main>

      <footer className="relative z-10 text-center text-[11px] text-[var(--text-muted)]">
        QUINTECH AI · Protected by Supabase Auth &amp; Row-Level Security
      </footer>
    </div>
  );
}
