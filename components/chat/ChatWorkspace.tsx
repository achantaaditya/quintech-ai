"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, Sparkles } from "lucide-react";
import {
  AIStatus,
  Attachment,
  Conversation,
  MessageFeedback,
  QuintechModelId,
} from "@/lib/types";
import { ChatInput } from "./ChatInput";
import { MessageBubble } from "./MessageBubble";
import { SuggestedPrompts } from "./SuggestedPrompts";

interface ChatWorkspaceProps {
  conversation: Conversation | null;
  aiStatus: AIStatus;
  selectedModel: QuintechModelId;
  draftInput: string;
  onDraftChange: (value: string) => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  onRegenerate: (messageId: string) => void;
  onEditUserMessage: (messageId: string, newContent: string) => void;
  onFeedback: (messageId: string, feedback: MessageFeedback) => void;
  speechSupported: boolean;
  ttsSupported: boolean;
  isListening: boolean;
  speakingMessageId: string | null;
  onToggleListening: () => void;
  onToggleSpeak: (messageId: string, text: string) => void;
}

export function ChatWorkspace({
  conversation,
  aiStatus,
  selectedModel,
  draftInput,
  onDraftChange,
  onSend,
  onStop,
  onRegenerate,
  onEditUserMessage,
  onFeedback,
  speechSupported,
  ttsSupported,
  isListening,
  speakingMessageId,
  onToggleListening,
  onToggleSpeak,
}: ChatWorkspaceProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const messages = useMemo(
    () => conversation?.messages ?? [],
    [conversation?.messages]
  );
  const isEmpty = messages.length === 0;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 180 || aiStatus !== "idle") {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, [messages, aiStatus]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 240);
  };

  const handleCopy = (content: string) => {
    void navigator.clipboard?.writeText(content).catch(() => {});
  };

  return (
    <div className="relative flex flex-1 flex-col min-h-0">
      {/* Scrollable Conversation Area */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 sm:px-6 pt-4 pb-6"
      >
        {isEmpty ? (
          <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center py-10 text-center">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/10 px-3.5 py-1 text-xs font-medium text-[var(--accent-violet)]">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              <span>Quintech Cosmic Core Ready</span>
            </div>

            <h2 className="font-display text-2xl sm:text-4xl font-semibold tracking-wider cosmic-heading-gradient">
              How can Quintech illuminate your work?
            </h2>
            <p className="mt-2.5 max-w-lg text-sm text-[var(--text-secondary)]">
              Ask anything, drop code or images, or ignite a prompt card below. Watch the 3D core respond to every thought.
            </p>

            <div className="mt-8 w-full">
              <SuggestedPrompts
                onSelectPrompt={(prompt) => {
                  onSend(prompt, []);
                }}
              />
            </div>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isBusy={aiStatus !== "idle"}
                ttsSupported={ttsSupported}
                isSpeaking={speakingMessageId === msg.id}
                onCopy={handleCopy}
                onRegenerate={onRegenerate}
                onEditUserMessage={onEditUserMessage}
                onFeedback={onFeedback}
                onToggleSpeak={onToggleSpeak}
              />
            ))}
          </div>
        )}
      </div>

      {/* Scroll to Bottom Floating Pill */}
      {showScrollBottom && (
        <div className="pointer-events-none absolute bottom-32 left-0 right-0 flex justify-center">
          <button
            type="button"
            onClick={() =>
              scrollRef.current?.scrollTo({
                top: scrollRef.current.scrollHeight,
                behavior: "smooth",
              })
            }
            aria-label="Scroll to latest message"
            className="pointer-events-auto glass-panel-elevated inline-flex h-9 w-9 items-center justify-center rounded-full text-cyan-300 shadow-lg transition hover:scale-105 cursor-pointer"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer Dock */}
      <div className="px-3 sm:px-6 pb-4 pt-2">
        <ChatInput
          value={draftInput}
          onChange={onDraftChange}
          onSend={onSend}
          onStop={onStop}
          aiStatus={aiStatus}
          selectedModel={selectedModel}
          speechSupported={speechSupported}
          isListening={isListening}
          onToggleListening={onToggleListening}
        />
        <p className="mt-2 text-center text-[11px] text-[var(--text-muted)]">
          QUINTECH AI by Quintech Technologies · Press <kbd className="rounded border border-white/15 px-1 py-0.5 font-mono text-[10px]">Ctrl+K</kbd> to search or start a session
        </p>
      </div>
    </div>
  );
}
