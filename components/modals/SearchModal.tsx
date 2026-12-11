"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MessageSquare, Plus, Search, X } from "lucide-react";
import { Conversation } from "@/lib/types";
import { formatRelativeTime } from "@/lib/utils";

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
}

export function SearchModal({
  open,
  onClose,
  conversations,
  onSelectConversation,
  onNewChat,
}: SearchModalProps) {
  const [query, setQuery] = useState("");

  const results = conversations.filter((c) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  });

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] p-4">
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
            aria-label="Quick search and new chat"
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.18 }}
            className="glass-panel-elevated relative z-10 w-full max-w-lg overflow-hidden rounded-2xl shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--glass-border)] px-4 py-3">
              <Search className="h-4 w-4 text-cyan-400" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search cosmic sessions or start a new chat…"
                className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close search"
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              <button
                type="button"
                onClick={() => {
                  onNewChat();
                  onClose();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl bg-violet-500/15 border border-violet-400/30 px-3 py-2.5 text-left text-xs font-semibold text-[var(--accent-violet)] hover:bg-violet-500/25 cursor-pointer"
              >
                <Plus className="h-4 w-4 text-cyan-400" />
                <span>Start New Cosmic Session</span>
              </button>

              {results.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    onSelectConversation(conv.id);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/[0.06] cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MessageSquare className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                    <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {conv.title}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {formatRelativeTime(conv.updatedAt)}
                  </span>
                </button>
              ))}

              {results.length === 0 && (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No matching conversations found.
                </p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
