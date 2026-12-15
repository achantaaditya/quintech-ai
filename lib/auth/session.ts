import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeRedirectPath } from "./redirect";

export { sanitizeRedirectPath };

export async function isAccountSuspended(userId: string): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  if (!admin) return false;

  const { data } = await admin
    .from("profiles")
    .select("status")
    .eq("id", userId)
    .maybeSingle();

  return data?.status === "suspended";
}

export async function getVerifiedServerUser(): Promise<{
  user: User | null;
  configured: boolean;
}> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { user: null, configured: false };
  }

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return { user: null, configured: true };
    }

    return { user, configured: true };
  } catch {
    return { user: null, configured: true };
  }
}

export async function requirePageUser(currentPath = "/chat"): Promise<User> {
  const { user, configured } = await getVerifiedServerUser();
  if (!configured) {
    redirect(
      `/login?redirectedFrom=${encodeURIComponent(currentPath)}&reason=auth_unconfigured`
    );
  }
  if (!user) {
    redirect(`/login?redirectedFrom=${encodeURIComponent(currentPath)}`);
  }
  if (await isAccountSuspended(user.id)) {
    redirect("/login?reason=suspended");
  }
  return user;
}

export async function requireApiUser(): Promise<
  { user: User; errorResponse?: never } | { user?: never; errorResponse: Response }
> {
  const { user, configured } = await getVerifiedServerUser();
  if (!configured) {
    return {
      errorResponse: Response.json(
        { error: "Authentication service is not configured on the server." },
        { status: 503 }
      ),
    };
  }
  if (!user) {
    return {
      errorResponse: Response.json(
        { error: "Authentication required. Please sign in to continue." },
        { status: 401 }
      ),
    };
  }
  if (await isAccountSuspended(user.id)) {
    return {
      errorResponse: Response.json(
        { error: "Your account has been suspended. Please contact support." },
        { status: 403 }
      ),
    };
  }
  return { user };
}
