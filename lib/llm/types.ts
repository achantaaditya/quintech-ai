import { Attachment, QuintechModelId } from "@/lib/types";

export type LLMProviderName =
  | "gemini"
  | "anthropic"
  | "openai"
  | "nvidia"
  | "demo";

export interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
}

export interface StreamChatOptions {
  messages: IncomingMessage[];
  modelId: QuintechModelId;
  signal: AbortSignal;
}

export type SSEChunk =
  | { type: "meta"; provider: LLMProviderName; modelLabel: string }
  | { type: "delta"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };
