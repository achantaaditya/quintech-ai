import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { QuintechModelId } from "@/lib/types";

const accountPatchSchema = z
  .object({
    fullName: z.string().max(100).optional(),
    preferredModel: z
      .enum([
        "quintech-fast",
        "quintech-pro",
        "quintech-architect",
        "quintech-oracle",
      ])
      .optional(),
  })
  .refine(
    (d) => d.fullName !== undefined || d.preferredModel !== undefined,
    "No valid profile fields provided."
  );

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return Response.json(
      { error: "Database client unavailable." },
      { status: 503 }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, avatar_url, preferred_model, created_at, updated_at")
    .eq("id", auth.user.id)
    .maybeSingle();

  return Response.json({
    user: {
      id: auth.user.id,
      email: auth.user.email,
      emailConfirmedAt: auth.user.email_confirmed_at ?? null,
      providers: auth.user.app_metadata?.providers ?? ["email"],
      lastSignInAt: auth.user.last_sign_in_at ?? null,
    },
    profile: profile ?? {
      id: auth.user.id,
      email: auth.user.email ?? null,
      full_name:
        (auth.user.user_metadata?.full_name as string | undefined) ?? null,
      avatar_url:
        (auth.user.user_metadata?.avatar_url as string | undefined) ?? null,
      preferred_model: "quintech-pro",
    },
  });
}

export async function PATCH(req: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = accountPatchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message || "Invalid profile payload." },
      { status: 400 }
    );
  }

  const fullName =
    parsed.data.fullName !== undefined
      ? parsed.data.fullName.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 100)
      : undefined;

  const preferredModel: QuintechModelId | undefined = parsed.data.preferredModel;

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return Response.json(
      { error: "Database client unavailable." },
      { status: 503 }
    );
  }

  const updatePayload: Record<string, string> = {};
  if (fullName !== undefined) updatePayload.full_name = fullName;
  if (preferredModel !== undefined) updatePayload.preferred_model = preferredModel;

  if (Object.keys(updatePayload).length === 0) {
    return Response.json(
      { error: "No valid profile fields provided." },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("profiles")
    .upsert(
      {
        id: auth.user.id,
        email: auth.user.email ?? null,
        ...updatePayload,
      },
      { onConflict: "id" }
    )
    .select("id, email, full_name, avatar_url, preferred_model, updated_at")
    .single();

  if (error) {
    return Response.json(
      { error: "Unable to update profile right now." },
      { status: 500 }
    );
  }

  return Response.json({ profile: data });
}
