import { redirect } from "next/navigation";
import { ChatApp } from "@/components/chat/ChatApp";
import {
  getVerifiedServerUser,
  isAccountSuspended,
  requirePageUser,
} from "@/lib/auth/session";
import { getGuestChatConfig } from "@/lib/quota/guest";
import { UserSession } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string; conversationId?: string }>;
}) {
  const resolvedParams = await searchParams;
  const guestConfig = getGuestChatConfig();

  let sessionUser: UserSession;
  let supabaseConfigured = true;

  if (guestConfig.enabled) {
    const { user, configured } = await getVerifiedServerUser();
    supabaseConfigured = configured;

    if (user) {
      if (await isAccountSuspended(user.id)) {
        redirect("/login?reason=suspended");
      }
      sessionUser = {
        id: user.id,
        email: user.email ?? undefined,
        name:
          (user.user_metadata?.full_name as string | undefined) ||
          (user.user_metadata?.name as string | undefined) ||
          user.email?.split("@")[0],
        avatarUrl: user.user_metadata?.avatar_url as string | undefined,
        isGuest: false,
      };
    } else {
      sessionUser = {
        id: "guest",
        name: "Guest",
        isGuest: true,
      };
    }
  } else {
    const user = await requirePageUser("/chat");
    sessionUser = {
      id: user.id,
      email: user.email ?? undefined,
      name:
        (user.user_metadata?.full_name as string | undefined) ||
        (user.user_metadata?.name as string | undefined) ||
        user.email?.split("@")[0],
      avatarUrl: user.user_metadata?.avatar_url as string | undefined,
      isGuest: false,
    };
  }

  const initialPrompt =
    typeof resolvedParams.prompt === "string" && resolvedParams.prompt.trim()
      ? resolvedParams.prompt.trim().slice(0, 4000)
      : undefined;

  const initialConversationId =
    typeof resolvedParams.conversationId === "string" &&
    resolvedParams.conversationId.trim()
      ? resolvedParams.conversationId.trim()
      : undefined;

  return (
    <ChatApp
      initialUser={sessionUser}
      initialPrompt={initialPrompt}
      initialConversationId={initialConversationId}
      supabaseConfigured={supabaseConfigured}
      guestDefaults={
        sessionUser.isGuest
          ? {
              dailyLimit: guestConfig.maxMessagesPerDay,
              maxMessageChars: guestConfig.maxMessageChars,
              maxTokens: guestConfig.maxTokens,
            }
          : undefined
      }
    />
  );
}
