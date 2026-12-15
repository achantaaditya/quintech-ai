"use client";

import React, { useRef, useState } from "react";
import {
  ArrowUp,
  FileText,
  Mic,
  MicOff,
  Paperclip,
  Square,
  X,
} from "lucide-react";
import { getModelById } from "@/lib/models";
import { AIStatus, Attachment, QuintechModelId } from "@/lib/types";
import { cn, formatBytes, generateId } from "@/lib/utils";

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  aiStatus: AIStatus;
  selectedModel: QuintechModelId;
  speechSupported: boolean;
  isListening: boolean;
  onToggleListening: () => void;
  isGuest?: boolean;
  maxChars?: number;
}

const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024;

export function ChatInput({
  value,
  onChange,
  onSend,
  onStop,
  aiStatus,
  selectedModel,
  speechSupported,
  isListening,
  onToggleListening,
  isGuest = false,
  maxChars,
}: ChatInputProps) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isBusy = aiStatus !== "idle";
  const model = getModelById(selectedModel);

  const processFiles = async (files: FileList | File[]) => {
    if (isGuest) {
      setFileError("Sign in to upload or attach files.");
      return;
    }
    setFileError(null);
    const list = Array.from(files).slice(0, 5 - attachments.length);
    const next: Attachment[] = [];

    for (const file of list) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        setFileError(`"${file.name}" exceeds the 4 MB limit.`);
        continue;
      }

      if (
        file.type.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif|bmp|svg|ico)$/i.test(file.name)
      ) {
        setFileError(
          `Image files ("${file.name}") are not supported. Attach text or code files instead.`
        );
        continue;
      }

      const textContent = await file.text().catch(() => "");
      next.push({
        id: generateId(),
        name: file.name,
        type: file.type || "text/plain",
        size: file.size,
        textContent: textContent.slice(0, 15_000),
      });
    }

    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next].slice(0, 5));
    }
  };

  const handleSubmit = () => {
    if (isBusy) return;
    if (!value.trim() && attachments.length === 0) return;
    onSend(value, attachments);
    onChange("");
    setAttachments([]);
    setFileError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  return (
    <div className="w-full max-w-3xl mx-auto">
      {fileError && (
        <p className="mb-2 px-3 text-xs text-amber-300" role="alert">
          {fileError}
        </p>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isGuest) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (isGuest) {
            setFileError("Sign in to use this: file uploads require login.");
            return;
          }
          if (e.dataTransfer.files?.length) {
            void processFiles(e.dataTransfer.files);
          }
        }}
        className={cn(
          "glass-panel-elevated rounded-3xl p-3 transition-all duration-300",
          dragActive && "ring-2 ring-cyan-400 scale-[1.01]"
        )}
      >
        {/* Attachment Previews */}
        {attachments.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-2 px-1">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="relative flex items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-white/5 px-2.5 py-1.5 text-xs"
              >
                <FileText className="h-4 w-4 text-cyan-400" />
                <div className="max-w-[140px]">
                  <p className="truncate font-medium">{att.name}</p>
                  <p className="text-[10px] text-[var(--text-muted)]">
                    {formatBytes(att.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((p) => p.id !== att.id))
                  }
                  aria-label={`Remove ${att.name}`}
                  className="ml-1 rounded-full p-0.5 text-[var(--text-secondary)] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder={`Message ${model.name}… (Shift+Enter for new line)`}
          aria-label="Message input"
          className="w-full max-h-[180px] resize-none bg-transparent px-2.5 py-1.5 text-sm sm:text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />

        <div className="mt-2 flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.sql,.html,.css,.yml,.yaml,.xml,.sh"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  void processFiles(e.target.files);
                }
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={isGuest}
              onClick={() => {
                if (!isGuest) fileInputRef.current?.click();
              }}
              aria-label={isGuest ? "Sign in to use this" : "Attach text or code files"}
              title={isGuest ? "Sign in to use this" : "Attach text or code file"}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
                isGuest
                  ? "cursor-not-allowed opacity-45 text-[var(--text-muted)]"
                  : "text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
              )}
            >
              <Paperclip className="h-4 w-4" />
              <span className="hidden sm:inline">Attach</span>
            </button>

            {speechSupported && (
              <button
                type="button"
                onClick={onToggleListening}
                aria-label={isListening ? "Stop voice dictation" : "Start voice dictation"}
                title={isListening ? "Listening… click to stop" : "Voice input"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
                  isListening
                    ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/50 animate-pulse"
                    : "text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
                )}
              >
                {isListening ? (
                  <>
                    <MicOff className="h-4 w-4" />
                    <span className="hidden sm:inline">Listening…</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    <span className="hidden sm:inline">Voice</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {typeof maxChars === "number" && (
              <span
                className={cn(
                  "text-[11px] font-mono",
                  value.length > maxChars
                    ? "text-rose-400"
                    : "text-[var(--text-muted)]"
                )}
              >
                {value.length}/{maxChars}
              </span>
            )}
            <span className="hidden md:inline-block text-[11px] text-[var(--text-muted)]">
              {model.tagline}
            </span>

            {isBusy ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generating response"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-500/20 border border-rose-400/40 px-3.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!value.trim() && attachments.length === 0}
                aria-label="Send message"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-violet-600 via-indigo-500 to-cyan-500 text-white shadow-[0_0_24px_-4px_rgba(56,189,248,0.65)] transition hover:brightness-110 active:scale-95 disabled:opacity-35 disabled:shadow-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
