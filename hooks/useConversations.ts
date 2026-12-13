"use client";

import { useCallback, useEffect, useState } from "react";
import {
  clearGuestConversations,
  clearSupabaseConversations,
  createServerConversation,
  deleteSupabaseConversation,
  fetchUserConversations,
  loadGuestConversations,
  saveGuestConversations,
  updateServerConversation,
} from "@/lib/supabase/db";
import { Conversation, QuintechModelId, UserSession } from "@/lib/types";
import { generateId } from "@/lib/utils";

export function useConversations(
  user: UserSession,
  initialConversationId?: string
) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null
  );
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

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
        const cloudConvs = await fetchUserConversations();
        if (!cancelled) {
          setConversations(cloudConvs);
          setActiveConversationId((prev) => {
            if (
              initialConversationId &&
              cloudConvs.some((c) => c.id === initialConversationId)
            ) {
              return initialConversationId;
            }
            if (prev && cloudConvs.some((c) => c.id === prev)) {
              return prev;
            }
            return cloudConvs[0]?.id ?? null;
          });
        }
      }
      if (!cancelled) setIsLoadingHistory(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [user.id, user.isGuest, initialConversationId]);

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
        void createServerConversation({
          id: newConv.id,
          title: newConv.title,
          modelId: newConv.modelId,
        });
      }
      return newConv;
    },
    [user.isGuest]
  );

  const renameConversation = useCallback(
    (id: string, title: string) => {
      const clean = title.trim();
      if (!clean) return;
      const now = new Date().toISOString();

      setConversations((prev) =>
        prev.map((c) =>
          c.id !== id ? c : { ...c, title: clean, updatedAt: now }
        )
      );

      if (!user.isGuest) {
        void updateServerConversation(id, { title: clean });
      }
    },
    [user.isGuest]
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
      void clearSupabaseConversations();
    }
  }, [user.isGuest]);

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
