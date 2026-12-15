import { Attachment, QuintechModelId } from "@/lib/types";

export type LLMProviderName = "nvidia" | "demo";

export interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
}

export interface StreamChatOptions {
  messages: IncomingMessage[];
  modelId: QuintechModelId;
  signal: AbortSignal;
  maxTokensOverride?: number;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimated: boolean;
}

export type SSEChunk =
  | { type: "meta"; provider: LLMProviderName; modelLabel: string }
  | { type: "delta"; text: string }
  | { type: "usage"; usage: TokenUsage }
  | { type: "done" }
  | { type: "error"; message: string };
