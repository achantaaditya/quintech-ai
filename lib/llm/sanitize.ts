import { Attachment } from "@/lib/types";
import { IncomingMessage } from "./types";

const MAX_MESSAGES = 48;
const MAX_CONTENT_LENGTH = 24_000;
const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_DATA_LENGTH = 5_500_000; // ~4MB binary encoded as base64

export function sanitizeText(input: string): string {
  // Remove NUL and non-printable control chars except tab/LF/CR
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

export function validateIncomingMessages(raw: unknown): {
  valid: boolean;
  messages?: IncomingMessage[];
  error?: string;
} {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { valid: false, error: "At least one message is required." };
  }

  if (raw.length > MAX_MESSAGES) {
    return { valid: false, error: "Conversation window exceeds maximum message limit." };
  }

  const sanitized: IncomingMessage[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") {
      return { valid: false, error: "Malformed message payload." };
    }
    const record = item as Record<string, unknown>;
    if (record.role !== "user" && record.role !== "assistant") {
      return { valid: false, error: "Invalid message role." };
    }
    if (typeof record.content !== "string") {
      return { valid: false, error: "Message content must be text." };
    }

    const content = sanitizeText(record.content);
    if (content.length > MAX_CONTENT_LENGTH) {
      return { valid: false, error: "Message exceeds maximum character limit." };
    }

    let cleanAttachments: Attachment[] | undefined;
    if (Array.isArray(record.attachments) && record.attachments.length > 0) {
      if (record.attachments.length > MAX_ATTACHMENTS) {
        return { valid: false, error: "Too many attachments in a single message." };
      }

      cleanAttachments = [];
      for (const att of record.attachments) {
        if (!att || typeof att !== "object") continue;
        const a = att as Record<string, unknown>;
        const name = typeof a.name === "string" ? sanitizeText(a.name).slice(0, 180) : "file";
        const type = typeof a.type === "string" ? sanitizeText(a.type).slice(0, 100) : "application/octet-stream";
        const size = typeof a.size === "number" && Number.isFinite(a.size) ? a.size : 0;

        let dataUrl: string | undefined;
        if (typeof a.dataUrl === "string") {
          if (a.dataUrl.length > MAX_ATTACHMENT_DATA_LENGTH) {
            return { valid: false, error: `Attachment "${name}" is too large.` };
          }
          if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(a.dataUrl)) {
            dataUrl = a.dataUrl;
          }
        }

        let textContent: string | undefined;
        if (typeof a.textContent === "string") {
          textContent = sanitizeText(a.textContent).slice(0, 16_000);
        }

        cleanAttachments.push({
          id: typeof a.id === "string" ? a.id.slice(0, 64) : "att",
          name,
          type,
          size,
          dataUrl,
          textContent,
        });
      }
    }

    if (!content && (!cleanAttachments || cleanAttachments.length === 0)) {
      return { valid: false, error: "Empty messages are not allowed." };
    }

    sanitized.push({
      role: record.role,
      content: content || "Please inspect the attached file(s).",
      attachments: cleanAttachments,
    });
  }

  return { valid: true, messages: sanitized };
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateStore = new Map<string, RateBucket>();

export function checkRateLimit(clientKey: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const maxRequests = Number(process.env.RATE_LIMIT_MAX_REQUESTS || 30);
  const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
  const now = Date.now();

  // Opportunistic cleanup to keep memory bounded
  if (rateStore.size > 1000) {
    for (const [key, bucket] of rateStore.entries()) {
      if (bucket.resetAt <= now) rateStore.delete(key);
    }
  }

  const existing = rateStore.get(clientKey);
  if (!existing || existing.resetAt <= now) {
    rateStore.set(clientKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}
