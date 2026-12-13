import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

const upsertMessageSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(["user", "assistant"]),
  content: z.string().max(48_000),
  attachments: z
    .array(
      z.object({
        id: z.string().max(64),
        name: z.string().max(260),
        type: z.string().max(120),
        size: z.number().nonnegative(),
        textContent: z.string().max(32_000).optional(),
      })
    )
    .max(5)
    .optional(),
  feedback: z.enum(["up", "down"]).nullable().optional(),
  modelId: z
    .enum([
      "quintech-fast",
      "quintech-pro",
      "quintech-architect",
      "quintech-oracle",
    ])
    .optional(),
  model: z.string().max(160).optional(),
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  createdAt: z.string().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id: conversationId } = await context.params;
  if (!uuidSchema.safeParse(conversationId).success) {
    return Response.json({ error: "Invalid conversation ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = upsertMessageSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message || "Invalid message payload." },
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

  // Verify conversation belongs to authenticated user
  const { data: conv } = await supabase
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("user_id", auth.user.id)
    .maybeSingle();

  if (!conv) {
    return Response.json(
      { error: "Conversation not found or unauthorized." },
      { status: 404 }
    );
  }

  const { error } = await supabase.from("messages").upsert(
    {
      id: parsed.data.id,
      conversation_id: conversationId,
      user_id: auth.user.id,
      role: parsed.data.role,
      content: parsed.data.content,
      attachments: parsed.data.attachments ?? [],
      feedback: parsed.data.feedback ?? null,
      model_id: parsed.data.modelId ?? null,
      model: parsed.data.model ?? null,
      input_tokens: parsed.data.inputTokens ?? 0,
      output_tokens: parsed.data.outputTokens ?? 0,
      ...(parsed.data.createdAt ? { created_at: parsed.data.createdAt } : {}),
    },
    { onConflict: "id" }
  );

  if (error) {
    return Response.json(
      { error: "Failed to persist message." },
      { status: 500 }
    );
  }

  // Touch conversation updated_at
  await supabase
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .eq("user_id", auth.user.id);

  return Response.json({ ok: true });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id: conversationId } = await context.params;
  if (!uuidSchema.safeParse(conversationId).success) {
    return Response.json({ error: "Invalid conversation ID." }, { status: 400 });
  }

  const { searchParams } = new URL(req.url);
  const afterIso = searchParams.get("after");
  if (!afterIso) {
    return Response.json(
      { error: "Missing 'after' timestamp parameter." },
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

  const { error } = await supabase
    .from("messages")
    .delete()
    .eq("conversation_id", conversationId)
    .eq("user_id", auth.user.id)
    .gte("created_at", afterIso);

  if (error) {
    return Response.json(
      { error: "Failed to truncate messages." },
      { status: 500 }
    );
  }

  return Response.json({ ok: true });
}
