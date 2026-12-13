import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

const patchConversationSchema = z
  .object({
    title: z.string().min(1).max(160).optional(),
    modelId: z
      .enum([
        "quintech-fast",
        "quintech-pro",
        "quintech-architect",
        "quintech-oracle",
      ])
      .optional(),
  })
  .refine(
    (d) => d.title !== undefined || d.modelId !== undefined,
    "No update fields provided."
  );

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: "Invalid conversation ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = patchConversationSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload." },
      { status: 400 }
    );
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return Response.json(
      { error: "Database service unavailable." },
      { status: 503 }
    );
  }

  const patch: Record<string, string> = {};
  if (parsed.data.title !== undefined) patch.title = parsed.data.title.trim();
  if (parsed.data.modelId !== undefined) patch.model_id = parsed.data.modelId;

  const { data, error } = await supabase
    .from("conversations")
    .update(patch)
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select("id, title, model_id, updated_at")
    .maybeSingle();

  if (error) {
    return Response.json(
      { error: "Failed to update conversation." },
      { status: 500 }
    );
  }
  if (!data) {
    return Response.json(
      { error: "Conversation not found." },
      { status: 404 }
    );
  }

  return Response.json({ conversation: data });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return Response.json({ error: "Invalid conversation ID." }, { status: 400 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return Response.json(
      { error: "Database service unavailable." },
      { status: 503 }
    );
  }

  const { data, error } = await supabase
    .from("conversations")
    .delete()
    .eq("id", id)
    .eq("user_id", auth.user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return Response.json(
      { error: "Failed to delete conversation." },
      { status: 500 }
    );
  }
  if (!data) {
    return Response.json(
      { error: "Conversation not found." },
      { status: 404 }
    );
  }

  return Response.json({ ok: true });
}
