"use client";

import { useCallback, useEffect, useState } from "react";
import {
  clearGuestConversations,
  clearSupabaseConversations,
  deleteSupabaseConversation,
  fetchUserConversations,
  loadGuestConversations,
  saveGuestConversations,
  upsertSupabaseConversation,
} from "@/lib/supabase/db";
import { Conversation, QuintechModelId, UserSession } from "@/lib/types";
import { generateId } from "@/lib/utils";

export function useConversations(user: UserSession) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

  // Load conversations on mount or when auth user changes
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoadingHistory(true);
      if (user.isGuest) {
        const guestConvs = loadGuestConversations();
        if (!cancelled) {
          setConversations(guestConvs);
          setActiveConversationId((prev) =>
            prev && guestConvs.some((c) => c.id === prev)
              ? prev
              : guestConvs[0]?.id ?? null
          );
        }
      } else {
        const cloudConvs = await fetchUserConversations(user.id);
        if (!cancelled) {
          setConversations(cloudConvs);
          setActiveConversationId((prev) =>
            prev && cloudConvs.some((c) => c.id === prev)
              ? prev
              : cloudConvs[0]?.id ?? null
          );
        }
      }
      if (!cancelled) setIsLoadingHistory(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [user.id, user.isGuest]);

  // Persist guest conversations automatically whenever conversations change
  useEffect(() => {
    if (user.isGuest && !isLoadingHistory) {
      saveGuestConversations(conversations);
    }
  }, [conversations, user.isGuest, isLoadingHistory]);

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) ?? null;

  const createConversation = useCallback(
    (modelId: QuintechModelId = "quintech-pro"): Conversation => {
      const now = new Date().toISOString();
      const newConv: Conversation = {
        id: generateId(),
        title: "New Cosmic Session",
        modelId,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(newConv.id);

      if (!user.isGuest) {
        void upsertSupabaseConversation(user.id, newConv);
      }
      return newConv;
    },
    [user.id, user.isGuest]
  );

  const renameConversation = useCallback(
    (id: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      const now = new Date().toISOString();
      let updatedConv: Conversation | undefined;

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          updatedConv = { ...c, title: clean, updatedAt: now };
          return updatedConv;
        })
      );

      if (!user.isGuest && updatedConv) {
        void upsertSupabaseConversation(user.id, updatedConv);
      }
    },
    [user.id, user.isGuest]
  );

  const deleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== id);
        if (activeConversationId === id) {
          setActiveConversationId(remaining[0]?.id ?? null);
        }
        return remaining;
      });

      if (!user.isGuest) {
        void deleteSupabaseConversation(id);
      }
    },
    [activeConversationId, user.isGuest]
  );

  const clearAllConversations = useCallback(() => {
    setConversations([]);
    setActiveConversationId(null);
    if (user.isGuest) {
      clearGuestConversations();
    } else {
      void clearSupabaseConversations(user.id);
    }
  }, [user.id, user.isGuest]);

  return {
    conversations,
    setConversations,
    activeConversation,
    activeConversationId,
    setActiveConversationId,
    isLoadingHistory,
    createConversation,
    renameConversation,
    deleteConversation,
    clearAllConversations,
  };
}
