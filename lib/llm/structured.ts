import { z } from "zod";
import { resolveActiveProvider } from "./providers";
import { TokenUsage } from "./types";

const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_NVIDIA_MODEL_PRO = "nvidia/nemotron-3-ultra-550b-a55b";
const DEFAULT_NVIDIA_MAX_TOKENS = 8192;
const DEFAULT_NVIDIA_TIMEOUT_MS = 90_000;

function extractJsonString(raw: string): string {
  // Strip optional <think>...</think> reasoning block before JSON
  const withoutThink = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();

  // Strip optional markdown code fences
  const fenceMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }

  const firstBrace = withoutThink.indexOf("{");
  const lastBrace = withoutThink.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return withoutThink.slice(firstBrace, lastBrace + 1);
  }

  return withoutThink;
}

async function callNvidiaJsonCompletion(params: {
  systemPrompt: string;
  userPrompt: string;
  signal?: AbortSignal;
}): Promise<{ rawText: string; model: string; usage: TokenUsage }> {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Service not configured: NVIDIA_API_KEY is missing on the server."
    );
  }

  const baseUrl = (
    process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL
  ).replace(/\/+$/, "");
  const model = process.env.NVIDIA_MODEL_PRO || DEFAULT_NVIDIA_MODEL_PRO;
  const rawMax = Number(process.env.NVIDIA_MAX_TOKENS);
  const maxTokens =
    Number.isFinite(rawMax) && rawMax > 0
      ? Math.floor(rawMax)
      : DEFAULT_NVIDIA_MAX_TOKENS;
  const rawTimeout = Number(process.env.NVIDIA_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout > 0
      ? Math.floor(rawTimeout)
      : DEFAULT_NVIDIA_TIMEOUT_MS;

  const timeoutController = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);

  const onCallerAbort = () => timeoutController.abort();
  params.signal?.addEventListener("abort", onCallerAbort, { once: true });

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: params.systemPrompt },
          { role: "user", content: params.userPrompt },
        ],
        max_tokens: maxTokens,
        temperature: 0.25,
        stream: false,
      }),
      signal: timeoutController.signal,
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          "NVIDIA API authentication failed (401). Please verify NVIDIA_API_KEY."
        );
      }
      if (res.status === 429) {
        throw new Error(
          "NVIDIA API rate limit reached (429). Please retry shortly."
        );
      }
      throw new Error(`NVIDIA API request failed (${res.status}).`);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };

    const rawText = json.choices?.[0]?.message?.content ?? "";
    if (!rawText.trim()) {
      throw new Error("NVIDIA Nemotron returned an empty structured response.");
    }

    const inputTokens =
      typeof json.usage?.prompt_tokens === "number"
        ? json.usage.prompt_tokens
        : Math.max(
            1,
            Math.ceil(
              (params.systemPrompt.length + params.userPrompt.length) / 4
            )
          );
    const outputTokens =
      typeof json.usage?.completion_tokens === "number"
        ? json.usage.completion_tokens
        : Math.max(1, Math.ceil(rawText.length / 4));

    return {
      rawText,
      model,
      usage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        estimated: typeof json.usage?.prompt_tokens !== "number",
      },
    };
  } catch (err) {
    if (timedOut) {
      throw new Error("NVIDIA API request timed out while generating document.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener("abort", onCallerAbort);
  }
}

export async function generateValidatedJson<T>(params: {
  schema: z.ZodType<T>;
  systemPrompt: string;
  userPrompt: string;
  demoFallback: () => T;
  signal?: AbortSignal;
}): Promise<{ data: T; provider: "nvidia" | "demo"; model: string; usage: TokenUsage }> {
  const { provider } = resolveActiveProvider();

  if (provider === "demo") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Service not configured: NVIDIA_API_KEY is missing on the server."
      );
    }
    return {
      data: params.demoFallback(),
      provider: "demo",
      model: "quintech-demo-core",
      usage: { inputTokens: 80, outputTokens: 160, totalTokens: 240, estimated: true },
    };
  }

  const strictSystem = `${params.systemPrompt}\n\nCRITICAL OUTPUT RULES:\n- Respond with ONE valid JSON object ONLY.\n- Do not include markdown fences, commentary, or trailing text outside the JSON object.\n- Strictly obey all field names, types, and array length bounds.`;

  const first = await callNvidiaJsonCompletion({
    systemPrompt: strictSystem,
    userPrompt: params.userPrompt,
    signal: params.signal,
  });

  const tryParse = (raw: string): { ok: true; value: T } | { ok: false; err: string } => {
    try {
      const cleaned = extractJsonString(raw);
      const parsedJson = JSON.parse(cleaned);
      const validated = params.schema.safeParse(parsedJson);
      if (validated.success) {
        return { ok: true, value: validated.data };
      }
      return {
        ok: false,
        err: validated.error.issues
          .slice(0, 4)
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      };
    } catch (e) {
      return {
        ok: false,
        err: e instanceof Error ? e.message : "Invalid JSON syntax",
      };
    }
  };

  const firstAttempt = tryParse(first.rawText);
  if (firstAttempt.ok) {
    return {
      data: firstAttempt.value,
      provider: "nvidia",
      model: first.model,
      usage: first.usage,
    };
  }

  // One automatic structured repair attempt if Nemotron output had minor schema drift
  const repairPrompt = `Your previous JSON output failed validation with:\n${firstAttempt.err}\n\nOriginal request:\n${params.userPrompt}\n\nReturn ONLY a corrected valid JSON object matching the exact schema.`;
  const second = await callNvidiaJsonCompletion({
    systemPrompt: strictSystem,
    userPrompt: repairPrompt,
    signal: params.signal,
  });

  const secondAttempt = tryParse(second.rawText);
  if (secondAttempt.ok) {
    return {
      data: secondAttempt.value,
      provider: "nvidia",
      model: second.model,
      usage: {
        inputTokens: first.usage.inputTokens + second.usage.inputTokens,
        outputTokens: first.usage.outputTokens + second.usage.outputTokens,
        totalTokens: first.usage.totalTokens + second.usage.totalTokens,
        estimated: first.usage.estimated || second.usage.estimated,
      },
    };
  }

  throw new Error(
    `Model output failed structured schema validation: ${secondAttempt.err}`
  );
}
