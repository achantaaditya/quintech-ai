import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { Attachment, ChatMessage, Conversation, QuintechModelId } from "@/lib/types";

export const dynamic = "force-dynamic";

const createConversationSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(1).max(160).default("New Cosmic Session"),
  modelId: z
    .enum([
      "quintech-fast",
      "quintech-pro",
      "quintech-architect",
      "quintech-oracle",
    ])
    .default("quintech-pro"),
});

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return Response.json(
      { error: "Database service unavailable." },
      { status: 503 }
    );
  }

  const { data: convRows, error: convErr } = await supabase
    .from("conversations")
    .select("id, title, model_id, created_at, updated_at")
    .eq("user_id", auth.user.id)
    .order("updated_at", { ascending: false })
    .limit(100);

  if (convErr) {
    return Response.json(
      { error: "Failed to load conversations." },
      { status: 500 }
    );
  }

  const convIds = (convRows ?? []).map((c) => c.id);
  if (convIds.length === 0) {
    return Response.json({ conversations: [] });
  }

  const { data: msgRows, error: msgErr } = await supabase
    .from("messages")
    .select(
      "id, conversation_id, role, content, attachments, feedback, model_id, created_at"
    )
    .eq("user_id", auth.user.id)
    .in("conversation_id", convIds)
    .order("created_at", { ascending: true });

  if (msgErr) {
    return Response.json(
      { error: "Failed to load conversation messages." },
      { status: 500 }
    );
  }

  const byConv = new Map<string, ChatMessage[]>();
  for (const m of msgRows ?? []) {
    const list = byConv.get(m.conversation_id) ?? [];
    list.push({
      id: m.id,
      conversationId: m.conversation_id,
      role: m.role as "user" | "assistant",
      content: m.content,
      attachments: (m.attachments as Attachment[]) ?? [],
      feedback: (m.feedback as "up" | "down" | null) ?? null,
      modelId: (m.model_id as QuintechModelId) ?? undefined,
      createdAt: m.created_at,
    });
    byConv.set(m.conversation_id, list);
  }

  const conversations: Conversation[] = (convRows ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    modelId: (c.model_id as QuintechModelId) ?? "quintech-pro",
    messages: byConv.get(c.id) ?? [],
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  }));

  return Response.json({ conversations });
}

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createConversationSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message || "Invalid conversation payload." },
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

  const { data, error } = await supabase
    .from("conversations")
    .upsert(
      {
        ...(parsed.data.id ? { id: parsed.data.id } : {}),
        user_id: auth.user.id,
        title: parsed.data.title.trim() || "New Cosmic Session",
        model_id: parsed.data.modelId,
      },
      { onConflict: "id" }
    )
    .select("id, title, model_id, created_at, updated_at")
    .single();

  if (error || !data) {
    return Response.json(
      { error: "Unable to create conversation." },
      { status: 500 }
    );
  }

  return Response.json({
    conversation: {
      id: data.id,
      title: data.title,
      modelId: data.model_id as QuintechModelId,
      messages: [],
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    },
  });
}

export async function DELETE() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return Response.json(
      { error: "Database service unavailable." },
      { status: 503 }
    );
  }

  const { error } = await supabase
    .from("conversations")
    .delete()
    .eq("user_id", auth.user.id);

  if (error) {
    return Response.json(
      { error: "Failed to clear conversation history." },
      { status: 500 }
    );
  }

  return Response.json({ ok: true });
}
