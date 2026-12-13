import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiUser, requirePageUser } from "./session";

export type AdminRole = "admin" | "super_admin";

export async function getAdminRecord(
  userId: string
): Promise<{ role: AdminRole } | null> {
  const admin = getSupabaseAdminClient();
  if (!admin) return null;

  const { data } = await admin
    .from("admin_users")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();

  if (!data || (data.role !== "admin" && data.role !== "super_admin")) {
    return null;
  }
  return { role: data.role };
}

export async function requireAdminPage(): Promise<{
  user: User;
  role: AdminRole;
}> {
  const user = await requirePageUser("/admin");
  const record = await getAdminRecord(user.id);
  if (!record) {
    redirect("/dashboard?error=admin_required");
  }
  return { user, role: record.role };
}

export async function requireAdminApi(): Promise<
  | { user: User; role: AdminRole; errorResponse?: never }
  | { user?: never; role?: never; errorResponse: Response }
> {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth;

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      errorResponse: Response.json(
        { error: "Admin service is not configured on the server." },
        { status: 503 }
      ),
    };
  }

  const record = await getAdminRecord(auth.user.id);
  if (!record) {
    return {
      errorResponse: Response.json(
        { error: "Forbidden: Administrator privileges required." },
        { status: 403 }
      ),
    };
  }

  return { user: auth.user, role: record.role };
}

export async function writeAdminAuditLog(params: {
  adminId: string;
  action: string;
  targetUserId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const admin = getSupabaseAdminClient();
  if (!admin) return;

  await admin.from("admin_audit_log").insert({
    admin_id: params.adminId,
    action: params.action,
    target_user_id: params.targetUserId ?? null,
    details: params.details ?? {},
  });
}
