import { requireAdminApi } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return Response.json(
      { error: "Admin service unavailable." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(req.url);
  const query = (searchParams.get("q") || "").trim().toLowerCase();

  const [profilesRes, adminsRes, eventsRes, filesRes] = await Promise.all([
    admin
      .from("profiles")
      .select("id, email, full_name, plan, status, preferred_model, created_at, updated_at")
      .order("created_at", { ascending: false })
      .limit(200),
    admin.from("admin_users").select("user_id, role"),
    admin
      .from("usage_events")
      .select("user_id, feature, input_tokens, output_tokens, status, created_at")
      .order("created_at", { ascending: false })
      .limit(2000),
    admin
      .from("generated_files")
      .select("user_id, file_type, storage_bucket")
      .limit(2000),
  ]);

  const adminRoleMap = new Map<string, string>();
  for (const a of adminsRes.data ?? []) {
    adminRoleMap.set(a.user_id, a.role);
  }

  const userStats = new Map<
    string,
    {
      totalRequests: number;
      failedRequests: number;
      inputTokens: number;
      outputTokens: number;
      documentsCount: number;
      imagesCount: number;
    }
  >();

  const ensureStats = (uid: string) => {
    let s = userStats.get(uid);
    if (!s) {
      s = {
        totalRequests: 0,
        failedRequests: 0,
        inputTokens: 0,
        outputTokens: 0,
        documentsCount: 0,
        imagesCount: 0,
      };
      userStats.set(uid, s);
    }
    return s;
  };

  let globalRequests = 0;
  let globalFailed = 0;
  let globalInputTokens = 0;
  let globalOutputTokens = 0;

  for (const ev of eventsRes.data ?? []) {
    const s = ensureStats(ev.user_id);
    s.totalRequests += 1;
    globalRequests += 1;
    if (ev.status !== "success") {
      s.failedRequests += 1;
      globalFailed += 1;
    }
    const inTok = ev.input_tokens ?? 0;
    const outTok = ev.output_tokens ?? 0;
    s.inputTokens += inTok;
    s.outputTokens += outTok;
    globalInputTokens += inTok;
    globalOutputTokens += outTok;
  }

  let globalDocs = 0;
  let globalImages = 0;

  for (const f of filesRes.data ?? []) {
    const s = ensureStats(f.user_id);
    if (f.storage_bucket === "generated-images") {
      s.imagesCount += 1;
      globalImages += 1;
    } else if (f.storage_bucket === "generated-documents") {
      s.documentsCount += 1;
      globalDocs += 1;
    }
  }

  const allProfiles = profilesRes.data ?? [];
  const filtered = allProfiles.filter((p) => {
    if (!query) return true;
    return (
      (p.email ?? "").toLowerCase().includes(query) ||
      (p.full_name ?? "").toLowerCase().includes(query) ||
      p.id.toLowerCase().includes(query)
    );
  });

  const users = filtered.map((p) => {
    const stats = ensureStats(p.id);
    return {
      id: p.id,
      email: p.email ?? "",
      fullName: p.full_name ?? "",
      plan: p.plan,
      status: p.status,
      adminRole: adminRoleMap.get(p.id) ?? null,
      createdAt: p.created_at,
      ...stats,
    };
  });

  return Response.json({
    totals: {
      totalUsers: allProfiles.length,
      activeUsers: allProfiles.filter((p) => p.status === "active").length,
      suspendedUsers: allProfiles.filter((p) => p.status === "suspended").length,
      totalRequests: globalRequests,
      failedRequests: globalFailed,
      totalInputTokens: globalInputTokens,
      totalOutputTokens: globalOutputTokens,
      documentsGenerated: globalDocs,
      imagesGenerated: globalImages,
    },
    users,
  });
}
