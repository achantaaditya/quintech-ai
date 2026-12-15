import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import {
  createOwnedSignedDownloadUrl,
  uploadPrivateFileAndRecord,
} from "@/lib/files/storage";
import {
  generateImageFromProvider,
  refineImagePromptWithNemotron,
  resolveImageConfig,
} from "@/lib/images/provider";
import { checkBurstRateLimit } from "@/lib/quota/rateLimit";
import {
  commitFeatureUsage,
  releaseFeatureUsage,
  reserveFeatureUsage,
} from "@/lib/quota/service";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";

const imageRequestSchema = z.object({
  prompt: z.string().trim().min(3).max(1500),
  negativePrompt: z.string().trim().max(400).optional(),
  aspectRatio: z.enum(["1:1", "16:9", "9:16"]).default("1:1"),
  refineWithNemotron: z.boolean().default(true),
});

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local-client";
}

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const cfg = resolveImageConfig();
  const admin = getSupabaseAdminClient();

  let history: Array<{
    id: string;
    fileName: string;
    fileType: string;
    fileSize: number;
    createdAt: string;
    signedUrl: string | null;
  }> = [];

  if (admin) {
    const { data: rows } = await admin
      .from("generated_files")
      .select("id, file_name, file_type, file_size, created_at")
      .eq("user_id", auth.user.id)
      .eq("storage_bucket", "generated-images")
      .order("created_at", { ascending: false })
      .limit(12);

    history = await Promise.all(
      (rows ?? []).map(async (r) => {
        const signed = await createOwnedSignedDownloadUrl({
          userId: auth.user.id,
          fileId: r.id,
        });
        return {
          id: r.id,
          fileName: r.file_name,
          fileType: r.file_type,
          fileSize: r.file_size,
          createdAt: r.created_at,
          signedUrl: signed.ok ? signed.url : null,
        };
      })
    );
  }

  return Response.json({
    configured: cfg.configured,
    provider: cfg.provider,
    model: cfg.model,
    history,
  });
}

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const burst = await checkBurstRateLimit({
    ip: getClientIp(req),
    userId: auth.user.id,
    scope: "studio-image",
  });
  if (!burst.allowed) {
    return Response.json(
      { error: "Too many image requests. Please pause briefly." },
      { status: 429, headers: { "Retry-After": String(burst.retryAfterSeconds) } }
    );
  }

  const cfg = resolveImageConfig();
  if (!cfg.configured) {
    return Response.json(
      {
        error:
          "Image Studio is currently not configured. Set IMAGE_PROVIDER and IMAGE_API_KEY on the server to enable it.",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = imageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Invalid image generation payload.",
      },
      { status: 400 }
    );
  }

  const reservation = await reserveFeatureUsage(auth.user.id, "image", 1);
  if (!reservation.allowed || !reservation.reservationId) {
    const statusCode =
      reservation.code === "ACCOUNT_SUSPENDED"
        ? 403
        : reservation.code === "QUOTA_SERVICE_UNCONFIGURED" ||
          reservation.code === "QUOTA_RPC_ERROR"
        ? 503
        : 429;
    return Response.json(
      {
        error: reservation.message || "Image quota limit reached.",
        code: reservation.code,
      },
      { status: statusCode }
    );
  }

  const reservationId = reservation.reservationId;

  try {
    let finalPrompt = parsed.data.prompt;
    let inputTokens = 0;
    let outputTokens = 0;

    if (parsed.data.refineWithNemotron) {
      const refined = await refineImagePromptWithNemotron({
        prompt: parsed.data.prompt,
        aspectRatio: parsed.data.aspectRatio,
        signal: req.signal,
      });
      finalPrompt = refined.refinedPrompt;
      inputTokens = refined.inputTokens;
      outputTokens = refined.outputTokens;
    }

    const generated = await generateImageFromProvider({
      prompt: finalPrompt,
      negativePrompt: parsed.data.negativePrompt,
      aspectRatio: parsed.data.aspectRatio,
      signal: req.signal,
    });

    const stored = await uploadPrivateFileAndRecord({
      userId: auth.user.id,
      bucket: "generated-images",
      fileName: `quintech-image.${generated.fileType}`,
      fileType: generated.fileType,
      contentType: generated.contentType,
      generationType: "text-to-image",
      data: generated.bytes,
    });

    await commitFeatureUsage(reservationId, {
      provider: generated.provider,
      model: generated.model,
      inputTokens,
      outputTokens,
    });

    return Response.json({
      file: {
        id: stored.id,
        fileName: stored.fileName,
        fileType: stored.fileType,
        fileSize: stored.fileSize,
        signedUrl: stored.signedUrl,
      },
      refinedPrompt: finalPrompt,
    });
  } catch (err) {
    await releaseFeatureUsage(reservationId, {
      provider: cfg.provider,
      model: cfg.model ?? undefined,
      errorCode: "IMAGE_GENERATION_FAILED",
      status: "refunded",
    });

    return Response.json(
      {
        error:
          err instanceof Error ? err.message : "Image generation failed.",
      },
      { status: 500 }
    );
  }
}
