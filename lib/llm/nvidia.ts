import { getModelById } from "@/lib/models";
import { buildMessageTextWithTextAttachments } from "./messageUtils";
import { SSEChunk, StreamChatOptions, TokenUsage } from "./types";

const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_NVIDIA_MODEL_PRO = "nvidia/nemotron-3-ultra-550b-a55b";
const DEFAULT_NVIDIA_MODEL_FAST = "nvidia/nemotron-3-super-120b-a12b";
const DEFAULT_NVIDIA_MAX_TOKENS = 8192;
const DEFAULT_NVIDIA_TIMEOUT_MS = 90_000;

function estimateTokens(charCount: number): number {
  if (charCount <= 0) return 0;
  return Math.max(1, Math.ceil(charCount / 4));
}

function formatNvidiaHttpError(
  status: number,
  rawBody: string,
  modelName: string
): string {
  if (status === 401 || status === 403) {
    return "NVIDIA API authentication failed (401). Please verify that NVIDIA_API_KEY is valid on the server.";
  }
  if (status === 404) {
    return `NVIDIA model "${modelName}" or endpoint was not found (404). Check NVIDIA_BASE_URL, NVIDIA_MODEL_PRO, and NVIDIA_MODEL_FAST.`;
  }
  if (status === 410) {
    return `NVIDIA model "${modelName}" has been retired by NVIDIA (410 Gone). Please update NVIDIA_MODEL_PRO / NVIDIA_MODEL_FAST in your environment configuration.`;
  }
  if (status === 429) {
    return "NVIDIA API rate limit reached (429). Please pause briefly and try again.";
  }
  if (status === 503) {
    return "NVIDIA inference service is temporarily unavailable (503). Please retry shortly.";
  }
  if (status >= 500) {
    return `NVIDIA inference service encountered a server error (${status}). Please try again shortly.`;
  }
  const snippet = rawBody.replace(/\s+/g, " ").trim().slice(0, 180);
  return snippet
    ? `NVIDIA API request failed (${status}): ${snippet}`
    : `NVIDIA API request failed (${status}).`;
}

/**
 * Streams a chat completion from NVIDIA's NIM Chat Completions API (Nemotron).
 * Reasoning fields (`reasoning_content` / `reasoning`) and optional leading
 * `<think>...</think>` blocks are suppressed so only final answer text streams.
 */
export async function* streamNvidia(
  options: StreamChatOptions
): AsyncGenerator<SSEChunk> {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Service not configured: NVIDIA_API_KEY is missing on the server."
    );
  }

  const baseUrl = (
    process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL
  ).replace(/\/+$/, "");

  const modelConfig = getModelById(options.modelId);
  const nvidiaModel =
    modelConfig.tier === "fast"
      ? process.env.NVIDIA_MODEL_FAST || DEFAULT_NVIDIA_MODEL_FAST
      : process.env.NVIDIA_MODEL_PRO || DEFAULT_NVIDIA_MODEL_PRO;

  const rawMaxTokens = Number(process.env.NVIDIA_MAX_TOKENS);
  const configuredMaxTokens =
    Number.isFinite(rawMaxTokens) && rawMaxTokens > 0
      ? Math.floor(rawMaxTokens)
      : DEFAULT_NVIDIA_MAX_TOKENS;
  const maxTokens =
    typeof options.maxTokensOverride === "number" &&
    Number.isFinite(options.maxTokensOverride) &&
    options.maxTokensOverride > 0
      ? Math.min(configuredMaxTokens, Math.floor(options.maxTokensOverride))
      : configuredMaxTokens;

  const rawTimeout = Number(process.env.NVIDIA_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout > 0
      ? Math.floor(rawTimeout)
      : DEFAULT_NVIDIA_TIMEOUT_MS;

  yield {
    type: "meta",
    provider: "nvidia",
    modelLabel: `${modelConfig.name} (${nvidiaModel})`,
  };

  const messages = [
    { role: "system", content: modelConfig.systemPrompt },
    ...options.messages.map((m) => ({
      role: m.role,
      content: buildMessageTextWithTextAttachments(m),
    })),
  ];

  const inputChars = messages.reduce((sum, m) => sum + m.content.length, 0);
  let outputChars = 0;
  let reportedUsage: TokenUsage | null = null;

  // Combine caller abort signal with configurable request timeout
  const timeoutController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);

  const onCallerAbort = () => timeoutController.abort();
  options.signal.addEventListener("abort", onCallerAbort, { once: true });

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: nvidiaModel,
        messages,
        max_tokens: maxTokens,
        stream: true,
        stream_options: { include_usage: true },
      }),
      signal: timeoutController.signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => "");
      throw new Error(formatNvidiaHttpError(res.status, errText, nvidiaModel));
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    // Guard against models that emit inline <think>...</think> tags inside content
    let checkedOpeningTag = false;
    let insideThinkTag = false;
    let pendingTagBuffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr || jsonStr === "[DONE]") continue;

        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(jsonStr) as Record<string, unknown>;
        } catch {
          // Ignore partial SSE JSON frames
          continue;
        }

        const usageObj = parsed.usage as
          | {
              prompt_tokens?: unknown;
              completion_tokens?: unknown;
              total_tokens?: unknown;
            }
          | null
          | undefined;
        if (
          usageObj &&
          typeof usageObj.prompt_tokens === "number" &&
          typeof usageObj.completion_tokens === "number"
        ) {
          reportedUsage = {
            inputTokens: usageObj.prompt_tokens,
            outputTokens: usageObj.completion_tokens,
            totalTokens:
              typeof usageObj.total_tokens === "number"
                ? usageObj.total_tokens
                : usageObj.prompt_tokens + usageObj.completion_tokens,
            estimated: false,
          };
        }

        const choices = parsed.choices as
          | Array<{ delta?: { content?: unknown } }>
          | undefined;
        const deltaContent = choices?.[0]?.delta?.content;

        // Ignore reasoning_content / reasoning deltas (where delta.content is null/undefined/empty)
        if (typeof deltaContent !== "string" || deltaContent.length === 0) {
          continue;
        }

        if (!checkedOpeningTag) {
          pendingTagBuffer += deltaContent;
          const ltrim = pendingTagBuffer.trimStart();
          if (ltrim.length === 0) {
            continue;
          }
          if ("<think>".startsWith(ltrim) && ltrim.length < "<think>".length) {
            continue;
          }
          checkedOpeningTag = true;
          if (ltrim.startsWith("<think>")) {
            insideThinkTag = true;
            pendingTagBuffer = ltrim.slice("<think>".length);
            const closeIdx = pendingTagBuffer.indexOf("</think>");
            if (closeIdx !== -1) {
              insideThinkTag = false;
              const after = pendingTagBuffer
                .slice(closeIdx + "</think>".length)
                .replace(/^\s+/, "");
              pendingTagBuffer = "";
              if (after) {
                outputChars += after.length;
                yield { type: "delta", text: after };
              }
            }
            continue;
          } else {
            const flush = pendingTagBuffer;
            pendingTagBuffer = "";
            outputChars += flush.length;
            yield { type: "delta", text: flush };
            continue;
          }
        }

        if (insideThinkTag) {
          pendingTagBuffer += deltaContent;
          const closeIdx = pendingTagBuffer.indexOf("</think>");
          if (closeIdx !== -1) {
            insideThinkTag = false;
            const after = pendingTagBuffer
              .slice(closeIdx + "</think>".length)
              .replace(/^\s+/, "");
            pendingTagBuffer = "";
            if (after) {
              outputChars += after.length;
              yield { type: "delta", text: after };
            }
          } else if (pendingTagBuffer.length > 32) {
            pendingTagBuffer = pendingTagBuffer.slice(-16);
          }
          continue;
        }

        outputChars += deltaContent.length;
        yield { type: "delta", text: deltaContent };
      }
    }

    if (!checkedOpeningTag && pendingTagBuffer) {
      outputChars += pendingTagBuffer.length;
      yield { type: "delta", text: pendingTagBuffer };
    }

    if (reportedUsage) {
      yield { type: "usage", usage: reportedUsage };
    } else {
      const estIn = estimateTokens(inputChars);
      const estOut = estimateTokens(outputChars);
      yield {
        type: "usage",
        usage: {
          inputTokens: estIn,
          outputTokens: estOut,
          totalTokens: estIn + estOut,
          estimated: true,
        },
      };
    }
  } catch (err) {
    if (options.signal.aborted) {
      return;
    }
    if (timedOut) {
      throw new Error(
        "NVIDIA API request timed out before completing. Please try again or switch to Quintech Fast."
      );
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error("Unable to reach NVIDIA inference API. Please try again.");
  } finally {
    clearTimeout(timeoutId);
    options.signal.removeEventListener("abort", onCallerAbort);
  }
}
