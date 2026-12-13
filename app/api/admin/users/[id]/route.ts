import { z } from "zod";
import { requireAdminApi, writeAdminAuditLog } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchUserSchema = z
  .object({
    plan: z.enum(["free", "pro"]).optional(),
    status: z.enum(["active", "suspended"]).optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .refine(
    (d) => d.plan !== undefined || d.status !== undefined,
    "At least one field (plan or status) must be provided."
  );

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const { id: targetUserId } = await context.params;
  if (!uuidSchema.safeParse(targetUserId).success) {
    return Response.json({ error: "Invalid user ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload." },
      { status: 400 }
    );
  }

  if (targetUserId === auth.user.id && parsed.data.status === "suspended") {
    return Response.json(
      { error: "Administrators cannot suspend their own account." },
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

  const { data: existing } = await admin
    .from("profiles")
    .select("id, email, plan, status")
    .eq("id", targetUserId)
    .maybeSingle();

  if (!existing) {
    return Response.json({ error: "User not found." }, { status: 404 });
  }

  const updateFields: Record<string, string> = {};
  if (parsed.data.plan !== undefined) updateFields.plan = parsed.data.plan;
  if (parsed.data.status !== undefined) updateFields.status = parsed.data.status;

  const { data: updated, error: updateErr } = await admin
    .from("profiles")
    .update(updateFields)
    .eq("id", targetUserId)
    .select("id, email, full_name, plan, status, updated_at")
    .single();

  if (updateErr || !updated) {
    return Response.json(
      { error: "Failed to update user profile." },
      { status: 500 }
    );
  }

  // Keep user_subscriptions aligned when plan is updated by admin
  if (parsed.data.plan !== undefined && parsed.data.plan !== existing.plan) {
    await admin
      .from("user_subscriptions")
      .update({ status: "canceled" })
      .eq("user_id", targetUserId)
      .eq("status", "active");

    await admin.from("user_subscriptions").insert({
      user_id: targetUserId,
      plan_name: parsed.data.plan,
      status: "active",
    });
  }

  const actions: string[] = [];
  if (parsed.data.plan && parsed.data.plan !== existing.plan) {
    actions.push(`PLAN:${existing.plan}->${parsed.data.plan}`);
  }
  if (parsed.data.status && parsed.data.status !== existing.status) {
    actions.push(
      parsed.data.status === "suspended" ? "SUSPEND_USER" : "REACTIVATE_USER"
    );
  }

  await writeAdminAuditLog({
    adminId: auth.user.id,
    action: actions.join(",") || "UPDATE_USER",
    targetUserId,
    details: {
      previousPlan: existing.plan,
      newPlan: updated.plan,
      previousStatus: existing.status,
      newStatus: updated.status,
      reason: parsed.data.reason ?? null,
    },
  });

  return Response.json({ user: updated });
}
