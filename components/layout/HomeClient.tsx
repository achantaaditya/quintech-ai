"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LazySceneCanvas } from "@/3d/LazySceneCanvas";
import { HeroLanding } from "@/components/layout/HeroLanding";
import { AuthModal } from "@/components/modals/AuthModal";
import { useDeviceTier } from "@/hooks/useDeviceTier";
import { useSettings } from "@/hooks/useSettings";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { UserSession } from "@/lib/types";

const GUEST_USER: UserSession = {
  id: "guest",
  name: "Guest",
  isGuest: true,
};

interface HomeClientProps {
  guestChatEnabled: boolean;
}

export function HomeClient({ guestChatEnabled }: HomeClientProps) {
  const router = useRouter();
  const { prefersReducedMotion, recommendedQuality } = useDeviceTier();
  const { settings, toggleTheme } = useSettings(recommendedQuality);

  const [user, setUser] = useState<UserSession>(GUEST_USER);
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (data.user) {
          setUser({
            id: data.user.id,
            email: data.user.email ?? undefined,
            name:
              (data.user.user_metadata?.full_name as string | undefined) ||
              (data.user.user_metadata?.name as string | undefined) ||
              data.user.email?.split("@")[0],
            avatarUrl: data.user.user_metadata?.avatar_url as
              | string
              | undefined,
            isGuest: false,
          });
        }
      })
      .catch(() => {});

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session?.user) {
          setUser({
            id: session.user.id,
            email: session.user.email ?? undefined,
            name:
              (session.user.user_metadata?.full_name as string | undefined) ||
              (session.user.user_metadata?.name as string | undefined) ||
              session.user.email?.split("@")[0],
            avatarUrl: session.user.user_metadata?.avatar_url as
              | string
              | undefined,
            isGuest: false,
          });
        } else {
          setUser(GUEST_USER);
        }
      }
    );

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleEnterChat = (initialPrompt?: string) => {
    const target = initialPrompt
      ? `/chat?prompt=${encodeURIComponent(initialPrompt)}`
      : "/chat";

    if (user.isGuest && !guestChatEnabled) {
      router.push(`/login?redirectedFrom=${encodeURIComponent(target)}`);
      return;
    }

    router.push(target);
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden">
      <LazySceneCanvas
        view="hero"
        aiStatus="idle"
        quality={settings.quality3D}
        theme={settings.theme}
        showInChat={settings.show3DInChat}
        prefersReducedMotion={prefersReducedMotion}
      />

      <HeroLanding
        theme={settings.theme}
        onToggleTheme={toggleTheme}
        onEnterChat={handleEnterChat}
        onOpenAuth={() => {
          if (user.isGuest) {
            setAuthOpen(true);
          } else {
            router.push("/account");
          }
        }}
        isGuest={user.isGuest}
        userName={user.name}
      />

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
