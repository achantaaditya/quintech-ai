"use client";

import { useCallback, useRef, useState } from "react";
import { TokenUsage } from "@/lib/llm/types";
import {
  createServerConversation,
  deleteSupabaseMessagesAfter,
  updateServerConversation,
  upsertSupabaseMessage,
} from "@/lib/supabase/db";
import {
  AIStatus,
  Attachment,
  ChatMessage,
  Conversation,
  MessageFeedback,
  QuintechModelId,
  UserSession,
} from "@/lib/types";
import { deriveConversationTitle, generateId } from "@/lib/utils";

interface UseChatStreamOptions {
  user: UserSession;
  conversations: Conversation[];
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  activeConversationId: string | null;
  createConversation: (modelId?: QuintechModelId) => Conversation;
  selectedModel: QuintechModelId;
  onCompleteReply?: (messageId: string, fullText: string) => void;
  onAfterStream?: () => void;
  onUnauthorized?: () => void;
}

export function useChatStream({
  user,
  conversations,
  setConversations,
  activeConversationId,
  createConversation,
  selectedModel,
  onCompleteReply,
  onAfterStream,
  onUnauthorized,
}: UseChatStreamOptions) {
  const [aiStatus, setAiStatus] = useState<AIStatus>("idle");
  const [providerLabel, setProviderLabel] = useState<string>("Quintech Core");
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
    setAiStatus("idle");
  }, []);

  const streamReply = useCallback(
    async (
      convId: string,
      historyForApi: ChatMessage[],
      modelId: QuintechModelId,
      assistantMsgId: string
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setAiStatus("thinking");

      let accumulated = "";
      let streamModelLabel: string | undefined;
      let streamUsage: TokenUsage | null = null;

      try {
        const endpoint = user.isGuest ? "/api/chat/guest" : "/api/chat";
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            modelId,
            messages: historyForApi.map((m) => ({
              role: m.role,
              content: m.content,
              attachments: user.isGuest ? undefined : m.attachments,
            })),
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const errPayload = await res.json().catch(() => ({}));
          if (res.status === 401 && !user.isGuest) {
            onUnauthorized?.();
          }
          throw new Error(
            errPayload.error || `Request failed with status ${res.status}`
          );
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const evt of events) {
            const line = evt
              .split("\n")
              .find((l) => l.startsWith("data:"));
            if (!line) continue;

            let payload: Record<string, unknown>;
            try {
              payload = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
            } catch {
              continue;
            }

            if (payload.type === "meta" && typeof payload.modelLabel === "string") {
              streamModelLabel = payload.modelLabel;
              setProviderLabel(payload.modelLabel);
            } else if (payload.type === "usage" && payload.usage) {
              streamUsage = payload.usage as TokenUsage;
            } else if (payload.type === "delta" && typeof payload.text === "string") {
              setAiStatus("streaming");
              accumulated += payload.text;
              setConversations((prev) =>
                prev.map((c) => {
                  if (c.id !== convId) return c;
                  return {
                    ...c,
                    updatedAt: new Date().toISOString(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: accumulated, isStreaming: true }
                        : m
                    ),
                  };
                })
              );
            } else if (payload.type === "error") {
              throw new Error(
                typeof payload.message === "string"
                  ? payload.message
                  : "Streaming error"
              );
            }
          }
        }

        const finalContent =
          accumulated ||
          "The cosmic signal completed without output. Please try again.";

        let finalizedMsg: ChatMessage | undefined;
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== convId) return c;
            return {
              ...c,
              updatedAt: new Date().toISOString(),
              messages: c.messages.map((m) => {
                if (m.id !== assistantMsgId) return m;
                finalizedMsg = {
                  ...m,
                  content: finalContent,
                  isStreaming: false,
                };
                return finalizedMsg;
              }),
            };
          })
        );

        if (!user.isGuest && finalizedMsg) {
          void upsertSupabaseMessage({
            ...finalizedMsg,
            model: streamModelLabel,
            inputTokens: streamUsage?.inputTokens ?? 0,
            outputTokens: streamUsage?.outputTokens ?? 0,
          });
        }

        onCompleteReply?.(assistantMsgId, finalContent);
      } catch (err) {
        if (controller.signal.aborted) {
          setConversations((prev) =>
            prev.map((c) =>
              c.id !== convId
                ? c
                : {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, isStreaming: false }
                        : m
                    ),
                  }
            )
          );
        } else {
          const message =
            err instanceof Error
              ? err.message
              : "Cosmic uplink interrupted. Please retry.";
          setConversations((prev) =>
            prev.map((c) =>
              c.id !== convId
                ? c
                : {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            content: accumulated
                              ? `${accumulated}\n\n**Connection Notice:** ${message}`
                              : `**Connection Notice:** ${message}`,
                            isStreaming: false,
                            error: true,
                          }
                        : m
                    ),
                  }
            )
          );
        }
      } finally {
        inFlightRef.current = false;
        setAiStatus("idle");
        abortRef.current = null;
        onAfterStream?.();
      }
    },
    [onAfterStream, onCompleteReply, onUnauthorized, setConversations, user.isGuest]
  );

  const sendMessage = useCallback(
    async (text: string, attachments: Attachment[] = []) => {
      if (inFlightRef.current) return;
      const trimmed = text.trim();
      if (!trimmed && attachments.length === 0) return;
      inFlightRef.current = true;

      let targetConv = conversations.find((c) => c.id === activeConversationId);
      if (!targetConv) {
        targetConv = createConversation(selectedModel);
      }
      const convId = targetConv.id;
      const now = new Date().toISOString();

      const userMsg: ChatMessage = {
        id: generateId(),
        conversationId: convId,
        role: "user",
        content: trimmed || "Please inspect the attached file(s).",
        attachments,
        createdAt: now,
      };

      const assistantMsgId = generateId();
      const placeholderAssistant: ChatMessage = {
        id: assistantMsgId,
        conversationId: convId,
        role: "assistant",
        content: "",
        modelId: selectedModel,
        createdAt: new Date(Date.now() + 1).toISOString(),
        isStreaming: true,
      };

      const nextTitle =
        targetConv.messages.length === 0
          ? deriveConversationTitle(userMsg.content)
          : targetConv.title;

      const updatedHistory = [...targetConv.messages, userMsg];

      setConversations((prev) =>
        prev.map((c) =>
          c.id !== convId
            ? c
            : {
                ...c,
                title: nextTitle,
                modelId: selectedModel,
                updatedAt: now,
                messages: [...updatedHistory, placeholderAssistant],
              }
        )
      );

      if (!user.isGuest) {
        await createServerConversation({
          id: convId,
          title: nextTitle,
          modelId: selectedModel,
        });
        await updateServerConversation(convId, {
          title: nextTitle,
          modelId: selectedModel,
        });
        await upsertSupabaseMessage(userMsg);
      }

      await streamReply(convId, updatedHistory, selectedModel, assistantMsgId);
    },
    [
      activeConversationId,
      conversations,
      createConversation,
      selectedModel,
      setConversations,
      streamReply,
      user.isGuest,
    ]
  );

  const regenerateMessage = useCallback(
    async (assistantMsgId: string) => {
      if (inFlightRef.current) return;
      const conv = conversations.find((c) => c.id === activeConversationId);
      if (!conv) return;
      inFlightRef.current = true;

      const idx = conv.messages.findIndex((m) => m.id === assistantMsgId);
      if (idx === -1) return;

      const historyBefore = conv.messages.slice(0, idx);
      const targetMsg = conv.messages[idx];

      if (!user.isGuest) {
        await deleteSupabaseMessagesAfter(conv.id, targetMsg.createdAt);
      }

      const freshAssistantId = generateId();
      const placeholder: ChatMessage = {
        id: freshAssistantId,
        conversationId: conv.id,
        role: "assistant",
        content: "",
        modelId: selectedModel,
        createdAt: new Date().toISOString(),
        isStreaming: true,
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id !== conv.id
            ? c
            : {
                ...c,
                updatedAt: new Date().toISOString(),
                messages: [...historyBefore, placeholder],
              }
        )
      );

      await streamReply(conv.id, historyBefore, selectedModel, freshAssistantId);
    },
    [
      activeConversationId,
      conversations,
      selectedModel,
      setConversations,
      streamReply,
      user.isGuest,
    ]
  );

  const editUserMessage = useCallback(
    async (userMsgId: string, newContent: string) => {
      if (inFlightRef.current) return;
      const clean = newContent.trim();
      if (!clean) return;

      const conv = conversations.find((c) => c.id === activeConversationId);
      if (!conv) return;
      inFlightRef.current = true;

      const idx = conv.messages.findIndex((m) => m.id === userMsgId);
      if (idx === -1) return;

      const existing = conv.messages[idx];
      const editedUserMsg: ChatMessage = {
        ...existing,
        content: clean,
      };

      if (!user.isGuest) {
        if (conv.messages[idx + 1]) {
          await deleteSupabaseMessagesAfter(conv.id, conv.messages[idx + 1].createdAt);
        }
        await upsertSupabaseMessage(editedUserMsg);
      }

      const assistantMsgId = generateId();
      const placeholder: ChatMessage = {
        id: assistantMsgId,
        conversationId: conv.id,
        role: "assistant",
        content: "",
        modelId: selectedModel,
        createdAt: new Date().toISOString(),
        isStreaming: true,
      };

      const truncatedHistory = [...conv.messages.slice(0, idx), editedUserMsg];

      setConversations((prev) =>
        prev.map((c) =>
          c.id !== conv.id
            ? c
            : {
                ...c,
                updatedAt: new Date().toISOString(),
                messages: [...truncatedHistory, placeholder],
              }
        )
      );

      await streamReply(conv.id, truncatedHistory, selectedModel, assistantMsgId);
    },
    [
      activeConversationId,
      conversations,
      selectedModel,
      setConversations,
      streamReply,
      user.isGuest,
    ]
  );

  const setMessageFeedback = useCallback(
    (messageId: string, feedback: MessageFeedback) => {
      let updatedMsg: ChatMessage | undefined;
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          messages: c.messages.map((m) => {
            if (m.id !== messageId) return m;
            updatedMsg = { ...m, feedback };
            return updatedMsg;
          }),
        }))
      );

      if (!user.isGuest && updatedMsg) {
        void upsertSupabaseMessage(updatedMsg);
      }
    },
    [setConversations, user.isGuest]
  );

  return {
    aiStatus,
    providerLabel,
    sendMessage,
    stopStreaming,
    regenerateMessage,
    editUserMessage,
    setMessageFeedback,
  };
}
