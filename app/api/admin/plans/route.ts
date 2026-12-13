import { z } from "zod";
import { requireAdminApi, writeAdminAuditLog } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const updateLimitSchema = z.object({
  planName: z.enum(["free", "pro"]),
  feature: z.enum([
    "chat",
    "image",
    "pdf",
    "docx",
    "xlsx",
    "pptx",
    "upload",
  ]),
  dailyLimit: z.number().int().min(0).max(100_000),
  monthlyLimit: z.number().int().min(0).max(1_000_000),
  enabled: z.boolean(),
});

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

  const [plansRes, limitsRes] = await Promise.all([
    admin.from("plans").select("*").order("name", { ascending: true }),
    admin
      .from("plan_limits")
      .select("*")
      .order("plan_name", { ascending: true })
      .order("feature", { ascending: true }),
  ]);

  return Response.json({
    plans: plansRes.data ?? [],
    limits: limitsRes.data ?? [],
  });
}

export async function PATCH(req: Request) {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = updateLimitSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message || "Invalid plan limit payload." },
      { status: 400 }
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return Response.json(
      { error: "Admin service unavailable." },
      { status: 503 }
    );
  }

  const { data: updated, error } = await admin
    .from("plan_limits")
    .upsert(
      {
        plan_name: parsed.data.planName,
        feature: parsed.data.feature,
        daily_limit: parsed.data.dailyLimit,
        monthly_limit: parsed.data.monthlyLimit,
        enabled: parsed.data.enabled,
      },
      { onConflict: "plan_name,feature" }
    )
    .select("*")
    .single();

  if (error || !updated) {
    return Response.json(
      { error: "Failed to update plan limits." },
      { status: 500 }
    );
  }

  await writeAdminAuditLog({
    adminId: auth.user.id,
    action: "UPDATE_PLAN_LIMITS",
    targetUserId: null,
    details: {
      planName: parsed.data.planName,
      feature: parsed.data.feature,
      dailyLimit: parsed.data.dailyLimit,
      monthlyLimit: parsed.data.monthlyLimit,
      enabled: parsed.data.enabled,
    },
  });

  return Response.json({ limit: updated });
}
