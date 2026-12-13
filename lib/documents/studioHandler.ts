import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import {
  AllowedFileType,
  sanitizeFileName,
  uploadPrivateFileAndRecord,
} from "@/lib/files/storage";
import { generateValidatedJson } from "@/lib/llm/structured";
import { checkBurstRateLimit } from "@/lib/quota/rateLimit";
import {
  commitFeatureUsage,
  QuotaFeature,
  releaseFeatureUsage,
  reserveFeatureUsage,
} from "@/lib/quota/service";

interface StudioRunOptions<TRequest, TDoc> {
  req: Request;
  feature: Extract<QuotaFeature, "pdf" | "docx" | "xlsx" | "pptx">;
  fileType: Extract<AllowedFileType, "pdf" | "docx" | "xlsx" | "pptx">;
  contentType: string;
  requestSchema: z.ZodType<TRequest>;
  docSchema: z.ZodType<TDoc>;
  buildPrompts: (input: TRequest) => {
    systemPrompt: string;
    userPrompt: string;
    generationType: string;
    fileBaseName: string;
  };
  demoFallback: (input: TRequest) => TDoc;
  render: (doc: TDoc) => Promise<Uint8Array | Buffer>;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local-client";
}

export async function handleStudioGeneration<TRequest, TDoc>(
  opts: StudioRunOptions<TRequest, TDoc>
): Promise<Response> {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const burst = await checkBurstRateLimit({
    ip: getClientIp(opts.req),
    userId: auth.user.id,
    scope: `studio-${opts.feature}`,
  });
  if (!burst.allowed) {
    return Response.json(
      { error: "Too many studio requests. Please pause briefly and try again." },
      { status: 429, headers: { "Retry-After": String(burst.retryAfterSeconds) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await opts.req.json();
  } catch {
    return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsedReq = opts.requestSchema.safeParse(rawBody);
  if (!parsedReq.success) {
    return Response.json(
      {
        error:
          parsedReq.error.issues[0]?.message ||
          "Invalid document generation request.",
      },
      { status: 400 }
    );
  }

  const reservation = await reserveFeatureUsage(auth.user.id, opts.feature, 1);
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
        error:
          reservation.message ||
          `You have reached your ${opts.feature.toUpperCase()} quota limit.`,
        code: reservation.code,
      },
      { status: statusCode }
    );
  }

  const reservationId = reservation.reservationId;
  let generatedProvider = "nvidia";
  let generatedModel = "";

  try {
    const { systemPrompt, userPrompt, generationType, fileBaseName } =
      opts.buildPrompts(parsedReq.data);

    const structured = await generateValidatedJson({
      schema: opts.docSchema,
      systemPrompt,
      userPrompt,
      demoFallback: () => opts.demoFallback(parsedReq.data),
      signal: opts.req.signal,
    });

    generatedProvider = structured.provider;
    generatedModel = structured.model;

    const binary = await opts.render(structured.data);
    const cleanName = `${sanitizeFileName(fileBaseName).replace(
      /\.(pdf|docx|xlsx|pptx)$/i,
      ""
    )}.${opts.fileType}`;

    const stored = await uploadPrivateFileAndRecord({
      userId: auth.user.id,
      bucket: "generated-documents",
      fileName: cleanName,
      fileType: opts.fileType,
      contentType: opts.contentType,
      generationType,
      data: binary,
    });

    await commitFeatureUsage(reservationId, {
      provider: generatedProvider,
      model: generatedModel,
      inputTokens: structured.usage.inputTokens,
      outputTokens: structured.usage.outputTokens,
    });

    return Response.json({
      file: {
        id: stored.id,
        fileName: stored.fileName,
        fileType: stored.fileType,
        fileSize: stored.fileSize,
        signedUrl: stored.signedUrl,
      },
      preview: structured.data,
      usage: structured.usage,
    });
  } catch (err) {
    await releaseFeatureUsage(reservationId, {
      provider: generatedProvider,
      model: generatedModel || undefined,
      errorCode: "STUDIO_GENERATION_FAILED",
      status: "refunded",
    });

    const message =
      err instanceof Error
        ? err.message
        : `Failed to generate ${opts.fileType.toUpperCase()} document.`;
    const status = message.includes("not configured") ? 503 : 500;
    return Response.json({ error: message }, { status });
  }
}
