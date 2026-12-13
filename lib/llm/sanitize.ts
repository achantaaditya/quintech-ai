import { z } from "zod";
import { Attachment, QuintechModelId } from "@/lib/types";
import { IncomingMessage } from "./types";

const MAX_MESSAGES = 48;
const MAX_CONTENT_LENGTH = 24_000;
const MAX_ATTACHMENTS = 5;

export function sanitizeText(input: string): string {
  // Remove NUL and non-printable control chars except tab/LF/CR
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

const attachmentSchema = z.object({
  id: z.string().max(64).optional(),
  name: z.string().max(260).optional(),
  type: z.string().max(120).optional(),
  size: z.number().finite().nonnegative().optional(),
  textContent: z.string().max(32_000).optional(),
});

const incomingMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(MAX_CONTENT_LENGTH + 2000),
  attachments: z.array(attachmentSchema).max(MAX_ATTACHMENTS).optional(),
});

export const chatRequestSchema = z.object({
  modelId: z
    .enum([
      "quintech-fast",
      "quintech-pro",
      "quintech-architect",
      "quintech-oracle",
    ])
    .default("quintech-pro"),
  messages: z.array(incomingMessageSchema).min(1).max(MAX_MESSAGES),
});

export function validateIncomingMessages(rawBody: unknown): {
  valid: boolean;
  modelId?: QuintechModelId;
  messages?: IncomingMessage[];
  error?: string;
} {
  const parsed = chatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      valid: false,
      error: firstIssue?.message || "Invalid chat request payload.",
    };
  }

  const sanitized: IncomingMessage[] = [];
  for (const item of parsed.data.messages) {
    const content = sanitizeText(item.content);
    if (content.length > MAX_CONTENT_LENGTH) {
      return {
        valid: false,
        error: "Message exceeds maximum character limit.",
      };
    }

    let cleanAttachments: Attachment[] | undefined;
    if (item.attachments && item.attachments.length > 0) {
      cleanAttachments = item.attachments.map((a) => ({
        id: a.id ? a.id.slice(0, 64) : "att",
        name: a.name ? sanitizeText(a.name).slice(0, 180) : "file",
        type: a.type ? sanitizeText(a.type).slice(0, 100) : "text/plain",
        size: a.size ?? 0,
        textContent: a.textContent
          ? sanitizeText(a.textContent).slice(0, 16_000)
          : undefined,
      }));
    }

    if (!content && (!cleanAttachments || cleanAttachments.length === 0)) {
      return { valid: false, error: "Empty messages are not allowed." };
    }

    sanitized.push({
      role: item.role,
      content: content || "Please inspect the attached file(s).",
      attachments: cleanAttachments,
    });
  }

  return {
    valid: true,
    modelId: parsed.data.modelId,
    messages: sanitized,
  };
}
