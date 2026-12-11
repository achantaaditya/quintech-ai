"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Copy,
  FileText,
  Pencil,
  RotateCcw,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  User,
  Volume2,
  X,
} from "lucide-react";
import { getModelById } from "@/lib/models";
import { ChatMessage, MessageFeedback } from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface MessageBubbleProps {
  message: ChatMessage;
  isBusy: boolean;
  ttsSupported: boolean;
  isSpeaking: boolean;
  onCopy: (content: string) => void;
  onRegenerate: (messageId: string) => void;
  onEditUserMessage: (messageId: string, newContent: string) => void;
  onFeedback: (messageId: string, feedback: MessageFeedback) => void;
  onToggleSpeak: (messageId: string, text: string) => void;
}

export function MessageBubble({
  message,
  isBusy,
  ttsSupported,
  isSpeaking,
  onCopy,
  onRegenerate,
  onEditUserMessage,
  onFeedback,
  onToggleSpeak,
}: MessageBubbleProps) {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const model = message.modelId ? getModelById(message.modelId) : null;

  const handleCopy = async () => {
    onCopy(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleSaveEdit = () => {
    if (!draft.trim() || isBusy) return;
    setIsEditing(false);
    onEditUserMessage(message.id, draft);
  };

  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      aria-label={isUser ? "Your message" : "Quintech AI response"}
      className={cn(
        "group flex w-full gap-3 sm:gap-4",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      {!isUser && (
        <div
          aria-hidden="true"
          className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-violet-400/35 bg-gradient-to-br from-violet-600/35 via-indigo-600/30 to-cyan-500/30 shadow-[0_0_20px_-4px_rgba(139,92,246,0.6)]"
        >
          <Sparkles
            className={cn(
              "h-4 w-4 text-cyan-300",
              message.isStreaming && "animate-pulse"
            )}
          />
        </div>
      )}

      <div
        className={cn(
          "relative flex flex-col gap-2",
          isUser ? "max-w-[88%] sm:max-w-[74%] items-end" : "w-full max-w-[92%] sm:max-w-[85%] items-start"
        )}
      >
        {/* Header Metadata */}
        <div className="flex items-center gap-2 px-1 text-[11px] text-[var(--text-secondary)]">
          <span className="font-semibold tracking-wide">
            {isUser ? "You" : "QUINTECH AI"}
          </span>
          {model && !isUser && (
            <span className="rounded-full border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-[var(--accent-violet)]">
              {model.name}
            </span>
          )}
        </div>

        {/* Message Surface */}
        <div
          className={cn(
            "w-full rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 transition-all duration-300",
            isUser
              ? "user-message-surface"
              : "glass-panel",
            message.error && "border-rose-500/40"
          )}
        >
          {/* Attachments */}
          {message.attachments && message.attachments.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {message.attachments.map((att) =>
                att.dataUrl ? (
                  <div
                    key={att.id}
                    className="overflow-hidden rounded-xl border border-white/15 bg-black/20"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={att.dataUrl}
                      alt={att.name}
                      className="max-h-44 max-w-[220px] object-cover"
                    />
                  </div>
                ) : (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-white/5 px-3 py-1.5 text-xs"
                  >
                    <FileText className="h-3.5 w-3.5 text-cyan-400" />
                    <span className="max-w-[160px] truncate font-medium">
                      {att.name}
                    </span>
                    <span className="text-[var(--text-muted)]">
                      {formatBytes(att.size)}
                    </span>
                  </div>
                )
              )}
            </div>
          )}

          {/* Body or Inline Editor */}
          {isEditing ? (
            <div className="space-y-2.5">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={3}
                aria-label="Edit message"
                className="w-full resize-none rounded-xl border border-cyan-400/40 bg-black/25 p-3 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-cyan-400"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setDraft(message.content);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 px-3 py-1 text-xs font-medium text-white shadow hover:opacity-95"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save &amp; Resend
                </button>
              </div>
            </div>
          ) : isUser ? (
            <p className="chat-prose whitespace-pre-wrap break-words">
              {message.content}
            </p>
          ) : message.content ? (
            <div>
              <MarkdownRenderer content={message.content} />
              {message.isStreaming && (
                <span
                  aria-label="Streaming response"
                  className="ml-1 inline-block h-4 w-2 translate-y-0.5 animate-pulse rounded-sm bg-cyan-400"
                />
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2.5 py-1 text-sm text-[var(--text-secondary)]">
              <span className="flex gap-1">
                <span className="h-2 w-2 rounded-full bg-violet-400 animate-bounce [animation-delay:-0.3s]" />
                <span className="h-2 w-2 rounded-full bg-cyan-400 animate-bounce [animation-delay:-0.15s]" />
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-bounce" />
              </span>
              <span className="text-xs tracking-wide">
                Synthesizing cosmic response…
              </span>
            </div>
          )}
        </div>

        {/* Action Bar */}
        {!message.isStreaming && !isEditing && (
          <div className="flex items-center gap-1 px-1 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200">
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy message"
              title="Copy"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-white/10 hover:text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>

            {isUser ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setDraft(message.content);
                  setIsEditing(true);
                }}
                aria-label="Edit message"
                title="Edit & resend"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-white/10 hover:text-[var(--text-primary)] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRegenerate(message.id)}
                  aria-label="Regenerate response"
                  title="Regenerate"
                  className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-white/10 hover:text-[var(--text-primary)] disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>

                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() => onToggleSpeak(message.id, message.content)}
                    aria-label={isSpeaking ? "Stop reading aloud" : "Read aloud"}
                    title={isSpeaking ? "Stop speaking" : "Read aloud"}
                    className={cn(
                      "rounded-lg p-1.5 transition hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
                      isSpeaking
                        ? "text-cyan-400"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {isSpeaking ? (
                      <Square className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onFeedback(
                      message.id,
                      message.feedback === "up" ? null : "up"
                    )
                  }
                  aria-label="Helpful response"
                  title="Helpful"
                  className={cn(
                    "rounded-lg p-1.5 transition hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
                    message.feedback === "up"
                      ? "text-emerald-400"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onFeedback(
                      message.id,
                      message.feedback === "down" ? null : "down"
                    )
                  }
                  aria-label="Unhelpful response"
                  title="Needs improvement"
                  className={cn(
                    "rounded-lg p-1.5 transition hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
                    message.feedback === "down"
                      ? "text-amber-400"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {isUser && (
        <div
          aria-hidden="true"
          className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/15"
        >
          <User className="h-4 w-4 text-cyan-300" />
        </div>
      )}
    </motion.article>
  );
}
