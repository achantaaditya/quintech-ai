"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  Settings,
  Sparkles,
  Sun,
} from "lucide-react";
import { getModelById, QUINTECH_MODELS } from "@/lib/models";
import type { GuestQuotaStatus } from "@/lib/quota/guest";
import type { FeatureQuotaSummary } from "@/lib/quota/summary";
import { AIStatus, QuintechModelId, ThemeMode } from "@/lib/types";
import { cn } from "@/lib/utils";

interface HeaderBarProps {
  onToggleSidebar: () => void;
  onReturnHero: () => void;
  selectedModel: QuintechModelId;
  onSelectModel: (id: QuintechModelId) => void;
  aiStatus: AIStatus;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  chatQuota?: FeatureQuotaSummary | null;
  guestQuota?: GuestQuotaStatus | null;
  isGuest?: boolean;
}

const STATUS_LABEL: Record<AIStatus, { text: string; dotClass: string }> = {
  idle: {
    text: "Core Ready",
    dotClass: "bg-violet-400",
  },
  thinking: {
    text: "Thinking Flux",
    dotClass: "bg-amber-400 animate-ping",
  },
  streaming: {
    text: "Streaming Pulse",
    dotClass: "bg-cyan-400 animate-pulse",
  },
};

export function HeaderBar({
  onToggleSidebar,
  onReturnHero,
  selectedModel,
  onSelectModel,
  aiStatus,
  theme,
  onToggleTheme,
  onOpenSearch,
  onOpenSettings,
  chatQuota,
  guestQuota,
  isGuest = false,
}: HeaderBarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const activeModel = getModelById(selectedModel);
  const statusInfo = STATUS_LABEL[aiStatus];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <header className="relative z-20 flex items-center justify-between gap-2 px-3 sm:px-6 pt-3 pb-2">
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          className="glass-panel inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-primary)] transition hover:border-cyan-400/50 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onReturnHero}
          title="Return to Cosmic 3D Hero"
          className="hidden sm:inline-flex items-center gap-2 rounded-xl px-2 py-1 text-left transition hover:bg-white/5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Sparkles className="h-4 w-4 text-amber-300" />
          <span className="font-display text-sm font-semibold tracking-[0.18em]">
            QUINTECH AI
          </span>
        </button>

        {/* Model Selector */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen((o) => !o)}
            aria-expanded={dropdownOpen}
            aria-haspopup="listbox"
            className="glass-panel inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-medium text-[var(--text-primary)] transition hover:border-violet-400/60 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: activeModel.accentColor }}
            />
            <span>{activeModel.name}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          </button>

          {dropdownOpen && (
            <div
              role="listbox"
              aria-label="Select Quintech model"
              className="glass-panel-elevated absolute left-0 mt-2 w-72 rounded-2xl p-2 shadow-2xl z-50"
            >
              {QUINTECH_MODELS.map((m) => {
                const selected = m.id === selectedModel;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onSelectModel(m.id);
                      setDropdownOpen(false);
                    }}
                    className={cn(
                      "w-full rounded-xl p-2.5 text-left transition cursor-pointer",
                      selected
                        ? "bg-violet-500/20 border border-violet-400/40"
                        : "hover:bg-white/[0.06] border border-transparent"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {m.name}
                      </span>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-[var(--accent-cyan)]">
                        {m.badge}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {m.description}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Telemetry & Actions */}
      <div className="flex items-center gap-2">
        {isGuest && guestQuota ? (
          <div
            title="Guest daily message allowance"
            className={cn(
              "hidden sm:inline-flex glass-panel h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium",
              guestQuota.dailyRemaining === 0
                ? "border-amber-400/50 text-amber-300"
                : "text-[var(--text-secondary)]"
            )}
          >
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            <span>
              Guest: {guestQuota.dailyRemaining}/{guestQuota.dailyLimit} left
            </span>
          </div>
        ) : (
          chatQuota && (
            <Link
              href="/dashboard"
              title="View daily and monthly quotas"
              className={cn(
                "hidden sm:inline-flex glass-panel h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition hover:border-cyan-400/50",
                chatQuota.limitReached
                  ? "border-amber-400/50 text-amber-300"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <LayoutDashboard className="h-3.5 w-3.5 text-cyan-400" />
              <span>
                {chatQuota.limitReached
                  ? "Limit Reached"
                  : `${chatQuota.dailyRemaining}/${chatQuota.dailyLimit} left`}
              </span>
            </Link>
          )
        )}

        <div
          aria-live="polite"
          className="hidden lg:inline-flex glass-panel h-9 items-center gap-2 rounded-xl px-3 text-xs text-[var(--text-secondary)]"
        >
          <span className={cn("h-2 w-2 rounded-full", statusInfo.dotClass)} />
          <span>{statusInfo.text}</span>
        </div>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search conversations"
          title="Search / New chat (Ctrl+K)"
          className="glass-panel inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Search className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Toggle theme"
          title={
            theme === "cosmic"
              ? "Switch to Aurora Light theme"
              : "Switch to Cosmic Dark theme"
          }
          className="glass-panel inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {theme === "cosmic" ? (
            <Sun className="h-4 w-4 text-amber-300" />
          ) : (
            <Moon className="h-4 w-4 text-indigo-600" />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open settings"
          title="Preferences"
          className="glass-panel inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
