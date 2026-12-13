import { requireAdminApi } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return Response.json(
      { error: "Admin service unavailable." },
      { status: 503 }
    );
  }

  const { data: logs, error } = await admin
    .from("admin_audit_log")
    .select("id, admin_id, action, target_user_id, details, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return Response.json(
      { error: "Failed to load audit log." },
      { status: 500 }
    );
  }

  return Response.json({ logs: logs ?? [] });
}
