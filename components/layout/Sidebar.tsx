"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { Conversation, UserSession } from "@/lib/types";
import { cn, formatRelativeTime } from "@/lib/utils";

interface SidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onOpenSearchModal: () => void;
  user: UserSession;
}

export function Sidebar({
  isOpen,
  onCloseMobile,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onRenameConversation,
  onDeleteConversation,
  onOpenSettings,
  onOpenAuth,
  onSignOut,
  onOpenSearchModal,
  user,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");

  const filtered = conversations.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  });

  const commitRename = (id: string) => {
    if (editTitle.trim()) {
      onRenameConversation(id, editTitle);
    }
    setEditingId(null);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col glass-panel rounded-none md:rounded-2xl p-3.5">
      {/* Top Action */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600/90 via-indigo-600/90 to-cyan-600/90 px-3.5 py-2.5 text-xs font-semibold text-white shadow-[0_0_24px_-6px_rgba(139,92,246,0.7)] transition hover:brightness-110 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Plus className="h-4 w-4" />
          <span>New Cosmic Chat</span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="md:hidden rounded-xl p-2 text-[var(--text-secondary)] hover:bg-white/10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Inline Search + Ctrl+K Trigger */}
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search sessions…"
          aria-label="Filter conversations"
          className="w-full rounded-xl border border-[var(--glass-border)] bg-white/[0.04] pl-8 pr-12 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-cyan-400/50"
        />
        <button
          type="button"
          onClick={onOpenSearchModal}
          title="Command Search (Ctrl+K)"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded border border-[var(--glass-border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          ⌘K
        </button>
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center px-3">
            <Sparkles className="h-6 w-6 text-violet-400/60 mb-2" />
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              {searchQuery ? "No matching sessions" : "No sessions yet"}
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Start a conversation to illuminate your history.
            </p>
          </div>
        ) : (
          filtered.map((conv) => {
            const isActive = conv.id === activeConversationId;
            const isEditing = editingId === conv.id;

            return (
              <div
                key={conv.id}
                className={cn(
                  "group relative flex items-center gap-2 rounded-xl px-2.5 py-2 transition-all duration-200",
                  isActive
                    ? "bg-gradient-to-r from-violet-600/25 to-cyan-500/15 border border-violet-400/40"
                    : "hover:bg-white/[0.06] border border-transparent"
                )}
              >
                <MessageSquare
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    isActive ? "text-cyan-400" : "text-[var(--text-muted)]"
                  )}
                />

                {isEditing ? (
                  <div className="flex flex-1 items-center gap-1">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename(conv.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      autoFocus
                      aria-label="Rename conversation"
                      className="w-full rounded bg-black/30 px-1.5 py-0.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => commitRename(conv.id)}
                      aria-label="Save title"
                      className="text-emerald-400 p-0.5"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      onCloseMobile();
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none"
                  >
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {conv.title}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      {formatRelativeTime(conv.updatedAt)}
                    </p>
                  </button>
                )}

                {!isEditing && (
                  <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(conv.id);
                        setEditTitle(conv.title);
                      }}
                      aria-label={`Rename ${conv.title}`}
                      className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)]"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteConversation(conv.id);
                      }}
                      aria-label={`Delete ${conv.title}`}
                      className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer Account & Settings */}
      <div className="mt-3 border-t border-[var(--glass-border)] pt-3 space-y-1.5">
        <div className="flex items-center justify-between rounded-xl bg-white/[0.03] px-2.5 py-2">
          {user.isGuest ? (
            <div
              title="Sign in to use this"
              className="flex items-center gap-2 min-w-0 flex-1 opacity-80"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500/30 to-cyan-500/30 border border-violet-400/30">
                <User className="h-3.5 w-3.5 text-cyan-300" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                  Guest Preview
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">
                  Not synced to cloud
                </p>
              </div>
            </div>
          ) : (
            <Link
              href="/account"
              className="flex items-center gap-2 min-w-0 flex-1 rounded-lg hover:opacity-90"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500/30 to-cyan-500/30 border border-violet-400/30">
                <User className="h-3.5 w-3.5 text-cyan-300" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {user.name || user.email}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">
                  Account & Profile
                </p>
              </div>
            </Link>
          )}

          {user.isGuest ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1 rounded-lg bg-violet-500/20 px-2 py-1 text-[11px] font-medium text-violet-300 hover:bg-violet-500/30 cursor-pointer"
            >
              <LogIn className="h-3 w-3" />
              <span>Sign In</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-white/10 hover:text-rose-300 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {user.isGuest ? (
          <>
            <button
              type="button"
              disabled
              title="Sign in to use this"
              aria-label="Document Studios — Sign in to use this"
              className="flex w-full cursor-not-allowed items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--text-muted)] opacity-50"
            >
              <span className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-violet-400" />
                <span>Document Studios</span>
              </span>
              <span className="text-[10px]">Locked</span>
            </button>
            <button
              type="button"
              disabled
              title="Sign in to use this"
              aria-label="Usage Dashboard — Sign in to use this"
              className="flex w-full cursor-not-allowed items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--text-muted)] opacity-50"
            >
              <span className="flex items-center gap-2">
                <LayoutDashboard className="h-4 w-4 text-cyan-400" />
                <span>Usage Dashboard</span>
              </span>
              <span className="text-[10px]">Locked</span>
            </button>
          </>
        ) : (
          <>
            <Link
              href="/studios"
              onClick={onCloseMobile}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-white/[0.06] hover:text-[var(--text-primary)]"
            >
              <Layers className="h-4 w-4 text-violet-400" />
              <span>Document Studios</span>
            </Link>

            <Link
              href="/dashboard"
              onClick={onCloseMobile}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-white/[0.06] hover:text-[var(--text-primary)]"
            >
              <LayoutDashboard className="h-4 w-4 text-cyan-400" />
              <span>Usage Dashboard</span>
            </Link>
          </>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-white/[0.06] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Settings className="h-4 w-4" />
          <span>Cosmic Preferences</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.aside
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 284, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            aria-label="Conversation history"
            className="hidden md:block shrink-0 overflow-hidden p-3 pr-0 h-screen"
          >
            <div className="h-full w-[272px]">{sidebarContent}</div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-40 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
              aria-label="Conversation history drawer"
              className="relative z-10 h-full w-72 max-w-[85vw]"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
