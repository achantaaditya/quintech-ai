import { requireApiUser } from "@/lib/auth/session";
import { resolveActiveProvider, streamLLMResponse } from "@/lib/llm/providers";
import { validateIncomingMessages } from "@/lib/llm/sanitize";
import { TokenUsage } from "@/lib/llm/types";
import { checkBurstRateLimit } from "@/lib/quota/rateLimit";
import {
  commitFeatureUsage,
  releaseFeatureUsage,
  reserveFeatureUsage,
} from "@/lib/quota/service";

export const runtime = "nodejs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") || "local-client";
}

export async function POST(req: Request) {
  // 1. Verify authenticated session server-side
  const auth = await requireApiUser();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  // 2. Durable per-IP and per-user burst protection
  const clientIp = getClientIp(req);
  const burst = await checkBurstRateLimit({
    ip: clientIp,
    userId: auth.user.id,
    scope: "chat",
  });
  if (!burst.allowed) {
    return Response.json(
      {
        error:
          "Too many rapid requests. Please pause briefly before sending another prompt.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(burst.retryAfterSeconds) },
      }
    );
  }

  // 3. Parse and zod-validate payload
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const validation = validateIncomingMessages(body);
  if (!validation.valid || !validation.messages || !validation.modelId) {
    return Response.json(
      { error: validation.error ?? "Invalid message payload." },
      { status: 400 }
    );
  }

  // 4. Verify NVIDIA configuration before reserving quota
  const { provider } = resolveActiveProvider();
  if (provider === "demo" && process.env.NODE_ENV === "production") {
    return Response.json(
      {
        error:
          "Service not configured: NVIDIA_API_KEY is missing on the server.",
      },
      { status: 503 }
    );
  }

  // 5. Atomically verify status + reserve quota unit
  const reservation = await reserveFeatureUsage(auth.user.id, "chat", 1);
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
          "You have reached your current chat quota limit.",
        code: reservation.code,
        plan: reservation.plan,
        dailyLimit: reservation.dailyLimit,
        dailyUsed: reservation.dailyUsed,
        monthlyLimit: reservation.monthlyLimit,
        monthlyUsed: reservation.monthlyUsed,
      },
      { status: statusCode }
    );
  }

  const reservationId = reservation.reservationId;
  const abortController = new AbortController();
  req.signal.addEventListener("abort", () => abortController.abort());

  const encoder = new TextEncoder();
  const modelId = validation.modelId;
  let finalized = false;

  const finalizeRelease = async (
    errorCode: string,
    status: "refunded" | "failed" = "refunded"
  ) => {
    if (finalized) return;
    finalized = true;
    await releaseFeatureUsage(reservationId, {
      provider,
      model: modelId,
      errorCode,
      status,
    });
  };

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
        );
      };

      let modelLabel: string = modelId;
      let tokenUsage: TokenUsage | null = null;
      let receivedContent = false;
      let streamErrored = false;

      try {
        for await (const chunk of streamLLMResponse({
          messages: validation.messages!,
          modelId,
          signal: abortController.signal,
        })) {
          if (abortController.signal.aborted) break;

          if (chunk.type === "meta") {
            modelLabel = chunk.modelLabel;
          } else if (chunk.type === "delta" && chunk.text.length > 0) {
            receivedContent = true;
          } else if (chunk.type === "usage") {
            tokenUsage = chunk.usage;
          } else if (chunk.type === "error") {
            streamErrored = true;
          }

          send(chunk);
        }

        if (abortController.signal.aborted) {
          await finalizeRelease("CLIENT_ABORTED", "refunded");
        } else if (streamErrored || !receivedContent) {
          await finalizeRelease(
            streamErrored ? "UPSTREAM_ERROR" : "EMPTY_RESPONSE",
            "refunded"
          );
        } else if (!finalized) {
          finalized = true;
          await commitFeatureUsage(reservationId, {
            provider,
            model: modelLabel,
            inputTokens: tokenUsage?.inputTokens ?? 0,
            outputTokens: tokenUsage?.outputTokens ?? 0,
          });
        }
      } catch (err) {
        await finalizeRelease("STREAM_EXCEPTION", "failed");
        send({
          type: "error",
          message:
            err instanceof Error
              ? err.message
              : `Streaming failure on provider ${provider}.`,
        });
      } finally {
        controller.close();
      }
    },
    async cancel() {
      abortController.abort();
      await finalizeRelease("STREAM_CANCELLED", "refunded");
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
