"use client";

import { ChatMessage, Conversation, QuintechModelId } from "@/lib/types";

const GUEST_STORAGE_KEY = "quintech_ai_conversations_v1";

// --- Legacy LocalStorage Helpers (no longer used for AI in authenticated mode) --

export function loadGuestConversations(): Conversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestConversations(conversations: Conversation[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(conversations));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearGuestConversations(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(GUEST_STORAGE_KEY);
}

// --- Server-Verified Authenticated Persistence Helpers ----------------------

export async function fetchUserConversations(): Promise<Conversation[]> {
  try {
    const res = await fetch("/api/conversations", { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as { conversations?: Conversation[] };
    return Array.isArray(data.conversations) ? data.conversations : [];
  } catch {
    return [];
  }
}

export async function createServerConversation(conv: {
  id: string;
  title: string;
  modelId: QuintechModelId;
}): Promise<void> {
  await fetch("/api/conversations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(conv),
  }).catch(() => {});
}

export async function updateServerConversation(
  convId: string,
  patch: { title?: string; modelId?: QuintechModelId }
): Promise<void> {
  await fetch(`/api/conversations/${encodeURIComponent(convId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  }).catch(() => {});
}

export async function deleteSupabaseConversation(convId: string): Promise<void> {
  await fetch(`/api/conversations/${encodeURIComponent(convId)}`, {
    method: "DELETE",
  }).catch(() => {});
}

export async function clearSupabaseConversations(): Promise<void> {
  await fetch("/api/conversations", { method: "DELETE" }).catch(() => {});
}

export async function upsertSupabaseMessage(
  message: ChatMessage & {
    model?: string;
    inputTokens?: number;
    outputTokens?: number;
  }
): Promise<void> {
  await fetch(
    `/api/conversations/${encodeURIComponent(message.conversationId)}/messages`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: message.id,
        role: message.role,
        content: message.content,
        attachments: message.attachments ?? [],
        feedback: message.feedback ?? null,
        modelId: message.modelId,
        model: message.model,
        inputTokens: message.inputTokens ?? 0,
        outputTokens: message.outputTokens ?? 0,
        createdAt: message.createdAt,
      }),
    }
  ).catch(() => {});
}

export async function deleteSupabaseMessagesAfter(
  conversationId: string,
  createdAtIso: string
): Promise<void> {
  await fetch(
    `/api/conversations/${encodeURIComponent(
      conversationId
    )}/messages?after=${encodeURIComponent(createdAtIso)}`,
    { method: "DELETE" }
  ).catch(() => {});
}
