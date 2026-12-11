import { resolveActiveProvider, streamLLMResponse } from "@/lib/llm/providers";
import { checkRateLimit, validateIncomingMessages } from "@/lib/llm/sanitize";
import { QuintechModelId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") || "local-client";
}

export async function POST(req: Request) {
  const clientIp = getClientIp(req);
  const rate = checkRateLimit(clientIp);
  if (!rate.allowed) {
    return Response.json(
      {
        error: "Rate limit exceeded. Please pause briefly before sending another prompt.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const record = (body ?? {}) as Record<string, unknown>;
  const validation = validateIncomingMessages(record.messages);
  if (!validation.valid || !validation.messages) {
    return Response.json(
      { error: validation.error ?? "Invalid message payload." },
      { status: 400 }
    );
  }

  const allowedModels: QuintechModelId[] = [
    "quintech-fast",
    "quintech-pro",
    "quintech-architect",
    "quintech-oracle",
  ];
  const modelId: QuintechModelId =
    typeof record.modelId === "string" &&
    allowedModels.includes(record.modelId as QuintechModelId)
      ? (record.modelId as QuintechModelId)
      : "quintech-pro";

  const abortController = new AbortController();
  req.signal.addEventListener("abort", () => abortController.abort());

  const encoder = new TextEncoder();
  const { provider } = resolveActiveProvider();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
        );
      };

      try {
        for await (const chunk of streamLLMResponse({
          messages: validation.messages!,
          modelId,
          signal: abortController.signal,
        })) {
          if (abortController.signal.aborted) break;
          send(chunk);
        }
      } catch (err) {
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
