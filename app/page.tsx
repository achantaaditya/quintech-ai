"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LazySceneCanvas } from "@/3d/LazySceneCanvas";
import { ChatWorkspace } from "@/components/chat/ChatWorkspace";
import { HeaderBar } from "@/components/layout/HeaderBar";
import { HeroLanding } from "@/components/layout/HeroLanding";
import { Sidebar } from "@/components/layout/Sidebar";
import { AuthModal } from "@/components/modals/AuthModal";
import { SearchModal } from "@/components/modals/SearchModal";
import { SettingsModal } from "@/components/modals/SettingsModal";
import { useChatStream } from "@/hooks/useChatStream";
import { useConversations } from "@/hooks/useConversations";
import { useDeviceTier } from "@/hooks/useDeviceTier";
import { useSettings } from "@/hooks/useSettings";
import { useSpeech } from "@/hooks/useSpeech";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { AppView, QuintechModelId, UserSession } from "@/lib/types";

const GUEST_USER: UserSession = {
  id: "guest",
  name: "Guest Explorer",
  isGuest: true,
};

export default function HomePage() {
  const { prefersReducedMotion, recommendedQuality } = useDeviceTier();
  const { settings, updateSettings, toggleTheme } = useSettings(recommendedQuality);

  const [view, setView] = useState<AppView>("hero");
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window === "undefined" ? true : window.innerWidth >= 768
  );
  const [selectedModel, setSelectedModel] = useState<QuintechModelId>("quintech-pro");
  const [draftInput, setDraftInput] = useState("");
  const [user, setUser] = useState<UserSession>(GUEST_USER);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Sync Supabase auth state when configured
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUser({
          id: data.user.id,
          email: data.user.email ?? undefined,
          name:
            data.user.user_metadata?.full_name ||
            data.user.user_metadata?.name ||
            data.user.email?.split("@")[0],
          avatarUrl: data.user.user_metadata?.avatar_url,
          isGuest: false,
        });
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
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
      } else {
        setUser(GUEST_USER);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  const {
    conversations,
    setConversations,
    activeConversation,
    activeConversationId,
    setActiveConversationId,
    createConversation,
    renameConversation,
    deleteConversation,
    clearAllConversations,
  } = useConversations(user);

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
  });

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

  const handleEnterChat = (initialPrompt?: string) => {
    setView("chat");
    if (!activeConversationId) {
      createConversation(selectedModel);
    }
    if (initialPrompt) {
      void sendMessage(initialPrompt, []);
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(GUEST_USER);
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden">
      {/* Persistent Cosmic 3D Scene (handles Hero -> Chat fly-through) */}
      <LazySceneCanvas
        view={view}
        aiStatus={aiStatus}
        quality={settings.quality3D}
        theme={settings.theme}
        showInChat={settings.show3DInChat}
        prefersReducedMotion={prefersReducedMotion}
      />

      <AnimatePresence mode="wait">
        {view === "hero" ? (
          <HeroLanding
            key="hero-view"
            theme={settings.theme}
            onToggleTheme={toggleTheme}
            onEnterChat={handleEnterChat}
            onOpenAuth={() => setAuthOpen(true)}
            isGuest={user.isGuest}
            userName={user.name}
          />
        ) : (
          <motion.div
            key="chat-view"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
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
              onSignOut={handleSignOut}
              onOpenSearchModal={() => setSearchOpen(true)}
              user={user}
            />

            <main className="flex flex-1 flex-col min-w-0 h-full">
              <HeaderBar
                onToggleSidebar={() => setSidebarOpen((o) => !o)}
                onReturnHero={() => setView("hero")}
                selectedModel={selectedModel}
                onSelectModel={setSelectedModel}
                aiStatus={aiStatus}
                theme={settings.theme}
                onToggleTheme={toggleTheme}
                onOpenSearch={() => setSearchOpen(true)}
                onOpenSettings={() => setSettingsOpen(true)}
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
              />
            </main>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modals */}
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
          setView("chat");
        }}
        onNewChat={() => {
          createConversation(selectedModel);
          setView("chat");
        }}
      />
    </div>
  );
}
