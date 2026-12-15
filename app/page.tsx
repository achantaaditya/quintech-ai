import { HomeClient } from "@/components/layout/HomeClient";
import { isGuestChatEnabled } from "@/lib/quota/guest";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const guestChatEnabled = isGuestChatEnabled();
  return <HomeClient guestChatEnabled={guestChatEnabled} />;
}
