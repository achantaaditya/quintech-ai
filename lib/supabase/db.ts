"use client";

import {
  Attachment,
  ChatMessage,
  Conversation,
  MessageFeedback,
  QuintechModelId,
} from "@/lib/types";
import { getSupabaseBrowserClient } from "./client";

const GUEST_STORAGE_KEY = "quintech_ai_conversations_v1";

// --- LocalStorage Guest Mode Helpers ----------------------------------------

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

// --- Supabase Authenticated Persistence Helpers -----------------------------

export async function fetchUserConversations(userId: string): Promise<Conversation[]> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return [];

  const { data: convRows, error: convErr } = await supabase
    .from("conversations")
    .select("id, title, model_id, created_at, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (convErr || !convRows) return [];

  const convIds = convRows.map((c) => c.id);
  if (convIds.length === 0) return [];

  const { data: msgRows } = await supabase
    .from("messages")
    .select("id, conversation_id, role, content, attachments, feedback, model_id, created_at")
    .in("conversation_id", convIds)
    .order("created_at", { ascending: true });

  const messagesByConv = new Map<string, ChatMessage[]>();
  for (const row of msgRows ?? []) {
    const list = messagesByConv.get(row.conversation_id) ?? [];
    list.push({
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role as "user" | "assistant",
      content: row.content,
      attachments: (row.attachments as Attachment[]) ?? [],
      feedback: (row.feedback as MessageFeedback) ?? null,
      modelId: (row.model_id as QuintechModelId) ?? undefined,
      createdAt: row.created_at,
    });
    messagesByConv.set(row.conversation_id, list);
  }

  return convRows.map((c) => ({
    id: c.id,
    title: c.title,
    modelId: (c.model_id as QuintechModelId) ?? "quintech-pro",
    messages: messagesByConv.get(c.id) ?? [],
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  }));
}

export async function upsertSupabaseConversation(
  userId: string,
  conv: Conversation
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;

  await supabase.from("conversations").upsert({
    id: conv.id,
    user_id: userId,
    title: conv.title,
    model_id: conv.modelId,
    created_at: conv.createdAt,
    updated_at: conv.updatedAt,
  });
}

export async function deleteSupabaseConversation(convId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;
  await supabase.from("conversations").delete().eq("id", convId);
}

export async function clearSupabaseConversations(userId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;
  await supabase.from("conversations").delete().eq("user_id", userId);
}

export async function upsertSupabaseMessage(
  userId: string,
  message: ChatMessage
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;

  await supabase.from("messages").upsert({
    id: message.id,
    conversation_id: message.conversationId,
    user_id: userId,
    role: message.role,
    content: message.content,
    attachments: message.attachments ?? [],
    feedback: message.feedback ?? null,
    model_id: message.modelId ?? null,
    created_at: message.createdAt,
  });
}

export async function deleteSupabaseMessagesAfter(
  conversationId: string,
  createdAtIso: string
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;

  await supabase
    .from("messages")
    .delete()
    .eq("conversation_id", conversationId)
    .gte("created_at", createdAtIso);
}
