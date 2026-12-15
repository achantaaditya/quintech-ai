import { NextResponse, type NextRequest } from "next/server";
import { resolveActiveProvider, streamLLMResponse } from "@/lib/llm/providers";
import { validateIncomingMessages } from "@/lib/llm/sanitize";
import {
  buildGuestCookieOptions,
  getGuestChatConfig,
  getGuestQuotaStatus,
  GUEST_COOKIE_NAME,
  normalizeGuestId,
  reserveGuestChatSlot,
} from "@/lib/quota/guest";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") || "local-client";
}

export async function GET(req: NextRequest) {
  const cfg = getGuestChatConfig();
  if (!cfg.enabled) {
    return NextResponse.json(
      {
        enabled: false,
        error: "Guest chat test mode is disabled on this server.",
      },
      { status: 403 }
    );
  }

  const rawCookie = req.cookies.get(GUEST_COOKIE_NAME)?.value;
  const { guestId, isNew } = normalizeGuestId(rawCookie);
  const quota = getGuestQuotaStatus(guestId, getClientIp(req));

  const res = NextResponse.json({ enabled: true, quota });
  if (isNew) {
    res.cookies.set(GUEST_COOKIE_NAME, guestId, buildGuestCookieOptions());
  }
  return res;
}

export async function POST(req: NextRequest) {
  const cfg = getGuestChatConfig();
  if (!cfg.enabled) {
    return NextResponse.json(
      {
        error:
          "Guest chat test mode is disabled. Please sign in to use QUINTECH AI.",
      },
      { status: 403 }
    );
  }

  const rawCookie = req.cookies.get(GUEST_COOKIE_NAME)?.value;
  const { guestId, isNew } = normalizeGuestId(rawCookie);
  const attachGuestCookie = (res: NextResponse) => {
    if (isNew) {
      res.cookies.set(GUEST_COOKIE_NAME, guestId, buildGuestCookieOptions());
    }
    return res;
  };

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return attachGuestCookie(
      NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      )
    );
  }

  const validation = validateIncomingMessages(body);
  if (!validation.valid || !validation.messages || !validation.modelId) {
    return attachGuestCookie(
      NextResponse.json(
        { error: validation.error ?? "Invalid message payload." },
        { status: 400 }
      )
    );
  }

  // Enforce guest restrictions: no file attachments & capped character length
  for (const msg of validation.messages) {
    if (msg.attachments && msg.attachments.length > 0) {
      return attachGuestCookie(
        NextResponse.json(
          {
            error:
              "File attachments require a signed-in account. Sign in to upload and analyze files.",
          },
          { status: 400 }
        )
      );
    }
  }

  const latestUserMsg = [...validation.messages]
    .reverse()
    .find((m) => m.role === "user");
  if (latestUserMsg && latestUserMsg.content.length > cfg.maxMessageChars) {
    return attachGuestCookie(
      NextResponse.json(
        {
          error: `Guest messages are limited to ${cfg.maxMessageChars} characters (${latestUserMsg.content.length} sent). Shorten your prompt or sign in.`,
        },
        { status: 400 }
      )
    );
  }

  const { provider } = resolveActiveProvider();
  if (provider === "demo" && process.env.NODE_ENV === "production") {
    return attachGuestCookie(
      NextResponse.json(
        {
          error:
            "Service not configured: NVIDIA_API_KEY is missing on the server.",
        },
        { status: 503 }
      )
    );
  }

  const clientIp = getClientIp(req);
  const reservation = reserveGuestChatSlot(guestId, clientIp);
  if (!reservation.allowed) {
    return attachGuestCookie(
      NextResponse.json(
        {
          error: reservation.message,
          reason: reservation.reason,
          quota: reservation.quota,
        },
        {
          status: 429,
          headers: { "Retry-After": String(reservation.retryAfterSeconds) },
        }
      )
    );
  }

  const abortController = new AbortController();
  req.signal.addEventListener("abort", () => abortController.abort());

  const encoder = new TextEncoder();
  const modelId = validation.modelId;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
        );
      };

      let receivedContent = false;
      let streamErrored = false;

      try {
        for await (const chunk of streamLLMResponse({
          messages: validation.messages!,
          modelId,
          signal: abortController.signal,
          maxTokensOverride: cfg.maxTokens,
        })) {
          if (abortController.signal.aborted) break;

          if (chunk.type === "delta" && chunk.text.length > 0) {
            receivedContent = true;
          } else if (chunk.type === "error") {
            streamErrored = true;
          }

          send(chunk);
        }

        if (abortController.signal.aborted || streamErrored || !receivedContent) {
          reservation.release();
        }
      } catch (err) {
        reservation.release();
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
      reservation.release();
    },
  });

  const response = new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });

  return attachGuestCookie(response);
}
