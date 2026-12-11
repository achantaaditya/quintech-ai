import { IncomingMessage } from "./types";

export function buildMessageTextWithTextAttachments(msg: IncomingMessage): string {
  const textAttachments = (msg.attachments ?? []).filter((a) => a.textContent);
  if (textAttachments.length === 0) return msg.content;

  const appendix = textAttachments
    .map((a) => `\n\n--- Attached file: ${a.name} ---\n${a.textContent}`)
    .join("");
  return `${msg.content}${appendix}`;
}

export function parseBase64DataUrl(
  dataUrl: string
): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}
