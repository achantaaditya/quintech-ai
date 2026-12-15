"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { LazySceneCanvas } from "@/3d/LazySceneCanvas";
import { ChatWorkspace } from "@/components/chat/ChatWorkspace";
import { HeaderBar } from "@/components/layout/HeaderBar";
import { Sidebar } from "@/components/layout/Sidebar";
import { AuthModal } from "@/components/modals/AuthModal";
import { SearchModal } from "@/components/modals/SearchModal";
import { SettingsModal } from "@/components/modals/SettingsModal";
import { useChatStream } from "@/hooks/useChatStream";
import { useConversations } from "@/hooks/useConversations";
import { useDeviceTier } from "@/hooks/useDeviceTier";
import { useQuotaSummary } from "@/hooks/useQuotaSummary";
import { useSettings } from "@/hooks/useSettings";
import { useSpeech } from "@/hooks/useSpeech";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { QuintechModelId, UserSession } from "@/lib/types";

interface ChatAppProps {
  initialUser: UserSession;
  initialPrompt?: string;
  initialConversationId?: string;
  supabaseConfigured?: boolean;
  guestDefaults?: {
    dailyLimit: number;
    maxMessageChars: number;
    maxTokens: number;
  };
}

export function ChatApp({
  initialUser,
  initialPrompt,
  initialConversationId,
  supabaseConfigured = true,
  guestDefaults,
}: ChatAppProps) {
  const router = useRouter();
  const { prefersReducedMotion, recommendedQuality } = useDeviceTier();
  const { settings, updateSettings, toggleTheme } = useSettings(recommendedQuality);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window === "undefined" ? true : window.innerWidth >= 768
  );
  const [selectedModel, setSelectedModel] = useState<QuintechModelId>("quintech-pro");
  const [draftInput, setDraftInput] = useState("");
  const [user, setUser] = useState<UserSession>(initialUser);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const sentInitialPromptRef = useRef(false);

  // Watch for session expiry or sign-out across tabs (authenticated sessions only)
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session?.user) {
        if (!initialUser.isGuest) {
          router.replace("/login?reason=session_expired");
        }
        return;
      }
      setUser({
        id: session.user.id,
        email: session.user.email ?? undefined,
        name:
          session.user.user_metadata?.full_name ||
          session.user.user_metadata?.name ||
          session.user.email?.split("@")[0],
        avatarUrl: session.user.user_metadata?.avatar_url,
        isGuest: false,
      });
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [initialUser.isGuest, router]);

  const {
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
  } = useConversations(user, initialConversationId);

  const { chatQuota, guestQuota, refreshQuota } = useQuotaSummary({
    isGuest: user.isGuest,
    guestDefaults,
  });

  const {
    isListening,
    speechSupported,
    ttsSupported,
    speakingMessageId,
    toggleListening,
    speakText,
  } = useSpeech((transcript) => {
    setDraftInput(transcript);
  });

  const handleAutoSpeak = useCallback(
    (messageId: string, fullText: string) => {
      if (settings.autoSpeak && ttsSupported) {
        speakText(messageId, fullText);
      }
    },
    [settings.autoSpeak, speakText, ttsSupported]
  );

  const {
    aiStatus,
    sendMessage,
    stopStreaming,
    regenerateMessage,
    editUserMessage,
    setMessageFeedback,
  } = useChatStream({
    user,
    conversations,
    setConversations,
    activeConversationId,
    createConversation,
    selectedModel,
    onCompleteReply: handleAutoSpeak,
    onAfterStream: () => {
      void refreshQuota();
    },
    onUnauthorized: () => {
      router.replace("/login?redirectedFrom=/chat&reason=session_expired");
    },
  });

  // Trigger initial prompt passed from Hero landing once history loads
  useEffect(() => {
    if (
      initialPrompt &&
      !isLoadingHistory &&
      !sentInitialPromptRef.current
    ) {
      sentInitialPromptRef.current = true;
      createConversation(selectedModel);
      void sendMessage(initialPrompt, []);
      router.replace("/chat");
    }
  }, [
    initialPrompt,
    isLoadingHistory,
    createConversation,
    selectedModel,
    sendMessage,
    router,
  ]);

  // Global Keyboard Shortcuts: Ctrl/Cmd + K for Search/New Chat, Escape to close modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setSettingsOpen(false);
        setAuthOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden">
      <LazySceneCanvas
        view="chat"
        aiStatus={aiStatus}
        quality={settings.quality3D}
        theme={settings.theme}
        showInChat={settings.show3DInChat}
        prefersReducedMotion={prefersReducedMotion}
      />

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
        className="relative z-10 flex h-screen w-full overflow-hidden"
      >
        <Sidebar
          isOpen={sidebarOpen}
          onCloseMobile={() => setSidebarOpen(false)}
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={(id) => {
            setActiveConversationId(id);
            const target = conversations.find((c) => c.id === id);
            if (target) setSelectedModel(target.modelId);
          }}
          onNewChat={() => createConversation(selectedModel)}
          onRenameConversation={renameConversation}
          onDeleteConversation={deleteConversation}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAuth={() => setAuthOpen(true)}
          onSignOut={() => void handleSignOut()}
          onOpenSearchModal={() => setSearchOpen(true)}
          user={user}
        />

        <main className="flex flex-1 flex-col min-w-0 h-full">
          <HeaderBar
            onToggleSidebar={() => setSidebarOpen((o) => !o)}
            onReturnHero={() => router.push("/")}
            selectedModel={selectedModel}
            onSelectModel={setSelectedModel}
            aiStatus={aiStatus}
            theme={settings.theme}
            onToggleTheme={toggleTheme}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            chatQuota={chatQuota}
            guestQuota={guestQuota}
            isGuest={user.isGuest}
          />

          <ChatWorkspace
            conversation={activeConversation}
            aiStatus={aiStatus}
            selectedModel={selectedModel}
            draftInput={draftInput}
            onDraftChange={setDraftInput}
            onSend={(text, atts) => void sendMessage(text, atts)}
            onStop={stopStreaming}
            onRegenerate={(msgId) => void regenerateMessage(msgId)}
            onEditUserMessage={(msgId, content) =>
              void editUserMessage(msgId, content)
            }
            onFeedback={setMessageFeedback}
            speechSupported={speechSupported}
            ttsSupported={ttsSupported}
            isListening={isListening}
            speakingMessageId={speakingMessageId}
            onToggleListening={toggleListening}
            onToggleSpeak={speakText}
            chatQuota={chatQuota}
            guestQuota={guestQuota}
            isGuest={user.isGuest}
            supabaseConfigured={supabaseConfigured}
          />
        </main>
      </motion.div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
        onClearHistory={clearAllConversations}
      />

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        conversations={conversations}
        onSelectConversation={(id) => {
          setActiveConversationId(id);
        }}
        onNewChat={() => {
          createConversation(selectedModel);
        }}
      />
    </div>
  );
}
