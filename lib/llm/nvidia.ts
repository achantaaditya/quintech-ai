import { getModelById } from "@/lib/models";
import { buildMessageTextWithTextAttachments } from "./messageUtils";
import { SSEChunk, StreamChatOptions } from "./types";

const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_NVIDIA_MODEL_PRO = "nvidia/nemotron-3-ultra-550b-a55b";
const NVIDIA_REQUEST_TIMEOUT_MS = 90_000;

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
  if (status >= 500) {
    return `NVIDIA inference service is temporarily unavailable (${status}). Please try again shortly.`;
  }
  const snippet = rawBody.replace(/\s+/g, " ").trim().slice(0, 180);
  return snippet
    ? `NVIDIA API request failed (${status}): ${snippet}`
    : `NVIDIA API request failed (${status}).`;
}

/**
 * Streams a chat completion from NVIDIA's OpenAI-compatible NIM API (Nemotron).
 * Reasoning fields (`reasoning_content` / `reasoning`) and optional leading
 * `<think>...</think>` blocks are suppressed so only final answer text streams.
 */
export async function* streamNvidia(
  options: StreamChatOptions
): AsyncGenerator<SSEChunk> {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    throw new Error(
      "NVIDIA_API_KEY is not configured on the server. Add it to .env.local to use NVIDIA Nemotron."
    );
  }

  const baseUrl = (
    process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL
  ).replace(/\/+$/, "");

  const modelConfig = getModelById(options.modelId);
  const proModel = process.env.NVIDIA_MODEL_PRO || DEFAULT_NVIDIA_MODEL_PRO;
  const nvidiaModel =
    modelConfig.tier === "fast"
      ? process.env.NVIDIA_MODEL_FAST || proModel
      : proModel;

  yield {
    type: "meta",
    provider: "nvidia",
    modelLabel: `${modelConfig.name} (${nvidiaModel})`,
  };

  const messages = [
    { role: "system", content: modelConfig.systemPrompt },
    ...options.messages.map((m) => {
      const hasImages = (m.attachments ?? []).some((a) => Boolean(a.dataUrl));
      if (!hasImages) {
        return {
          role: m.role,
          content: buildMessageTextWithTextAttachments(m),
        };
      }
      const blocks: Array<Record<string, unknown>> = [
        { type: "text", text: buildMessageTextWithTextAttachments(m) },
      ];
      for (const att of m.attachments ?? []) {
        if (att.dataUrl) {
          blocks.push({
            type: "image_url",
            image_url: { url: att.dataUrl },
          });
        }
      }
      return { role: m.role, content: blocks };
    }),
  ];

  // Combine caller abort signal with an explicit request timeout
  const timeoutController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, NVIDIA_REQUEST_TIMEOUT_MS);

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
        stream: true,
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
              if (after) yield { type: "delta", text: after };
            }
            continue;
          } else {
            const flush = pendingTagBuffer;
            pendingTagBuffer = "";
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
            if (after) yield { type: "delta", text: after };
          } else if (pendingTagBuffer.length > 32) {
            // Keep only tail characters needed to detect closing </think> tag
            pendingTagBuffer = pendingTagBuffer.slice(-16);
          }
          continue;
        }

        yield { type: "delta", text: deltaContent };
      }
    }

    if (!checkedOpeningTag && pendingTagBuffer) {
      yield { type: "delta", text: pendingTagBuffer };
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
