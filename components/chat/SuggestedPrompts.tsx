"use client";

import { motion } from "framer-motion";
import { Compass, Cpu, Layers, Sparkles } from "lucide-react";
import { SUGGESTED_PROMPTS, SuggestedPrompt } from "@/lib/models";
import { cn } from "@/lib/utils";

interface SuggestedPromptsProps {
  onSelectPrompt: (prompt: string) => void;
}

const ACCENT_MAP: Record<SuggestedPrompt["accent"], string> = {
  violet: "hover:border-violet-400/60 hover:shadow-[0_0_28px_-8px_rgba(139,92,246,0.5)]",
  cyan: "hover:border-cyan-400/60 hover:shadow-[0_0_28px_-8px_rgba(6,182,212,0.5)]",
  gold: "hover:border-amber-400/60 hover:shadow-[0_0_28px_-8px_rgba(245,158,11,0.45)]",
};

const ICON_MAP = {
  architecture: Cpu,
  shader: Sparkles,
  strategy: Compass,
  analysis: Layers,
};

export function SuggestedPrompts({ onSelectPrompt }: SuggestedPromptsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl mx-auto">
      {SUGGESTED_PROMPTS.map((item, idx) => {
        const Icon = ICON_MAP[item.id as keyof typeof ICON_MAP] ?? Sparkles;
        return (
          <motion.button
            key={item.id}
            type="button"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: idx * 0.06 }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.985 }}
            onClick={() => onSelectPrompt(item.prompt)}
            className={cn(
              "glass-panel group text-left rounded-2xl p-4 transition-all duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
              ACCENT_MAP[item.accent]
            )}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-violet)]">
                {item.category}
              </span>
              <Icon className="h-4 w-4 text-cyan-400/80 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6" />
            </div>
            <p className="text-sm font-medium leading-snug text-[var(--text-primary)]">
              {item.title}
            </p>
          </motion.button>
        );
      })}
    </div>
  );
}
