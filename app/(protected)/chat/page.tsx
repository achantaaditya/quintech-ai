import { ChatApp } from "@/components/chat/ChatApp";
import { requirePageUser } from "@/lib/auth/session";
import { UserSession } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string; conversationId?: string }>;
}) {
  const user = await requirePageUser("/chat");
  const resolvedParams = await searchParams;

  const sessionUser: UserSession = {
    id: user.id,
    email: user.email ?? undefined,
    name:
      (user.user_metadata?.full_name as string | undefined) ||
      (user.user_metadata?.name as string | undefined) ||
      user.email?.split("@")[0],
    avatarUrl: user.user_metadata?.avatar_url as string | undefined,
    isGuest: false,
  };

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
    />
  );
}
