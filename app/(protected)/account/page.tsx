import { AccountClient } from "@/components/account/AccountClient";
import { requirePageUser } from "@/lib/auth/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { QuintechModelId } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await requirePageUser("/account");
  const supabase = await getSupabaseServerClient();

  let profileFullName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    "";
  let preferredModel: QuintechModelId = "quintech-pro";

  if (supabase) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, preferred_model")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.full_name) profileFullName = profile.full_name;
    if (profile?.preferred_model) {
      preferredModel = profile.preferred_model as QuintechModelId;
    }
  }

  return (
    <AccountClient
      user={{
        id: user.id,
        email: user.email ?? "",
        emailConfirmedAt: user.email_confirmed_at ?? null,
        providers: Array.isArray(user.app_metadata?.providers)
          ? (user.app_metadata.providers as string[])
          : ["email"],
        lastSignInAt: user.last_sign_in_at ?? null,
        fullName: profileFullName,
        preferredModel,
      }}
    />
  );
}
