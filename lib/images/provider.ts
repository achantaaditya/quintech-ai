import { resolveActiveProvider } from "@/lib/llm/providers";

export type ImageProviderKind = "nvidia" | "stability" | "none";

export interface ImageConfig {
  configured: boolean;
  provider: ImageProviderKind;
  model: string | null;
  baseUrl: string | null;
}

const DEFAULT_NVIDIA_IMAGE_BASE_URL = "https://ai.api.nvidia.com/v1/genai";
const DEFAULT_NVIDIA_IMAGE_MODEL = "black-forest-labs/flux.1-dev";
const DEFAULT_STABILITY_BASE_URL = "https://api.stability.ai/v2beta";
const DEFAULT_STABILITY_MODEL = "stable-image/generate/core";

export function resolveImageConfig(): ImageConfig {
  const rawProvider = (process.env.IMAGE_PROVIDER || "none").toLowerCase();
  const apiKey = process.env.IMAGE_API_KEY;

  if (rawProvider === "nvidia" && apiKey) {
    return {
      configured: true,
      provider: "nvidia",
      model: process.env.IMAGE_MODEL || DEFAULT_NVIDIA_IMAGE_MODEL,
      baseUrl: (
        process.env.IMAGE_BASE_URL || DEFAULT_NVIDIA_IMAGE_BASE_URL
      ).replace(/\/+$/, ""),
    };
  }

  if (rawProvider === "stability" && apiKey) {
    return {
      configured: true,
      provider: "stability",
      model: process.env.IMAGE_MODEL || DEFAULT_STABILITY_MODEL,
      baseUrl: (
        process.env.IMAGE_BASE_URL || DEFAULT_STABILITY_BASE_URL
      ).replace(/\/+$/, ""),
    };
  }

  return {
    configured: false,
    provider: "none",
    model: null,
    baseUrl: null,
  };
}

function detectImageFormat(bytes: Buffer): {
  fileType: "png" | "jpg" | "webp";
  contentType: string;
} {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { fileType: "png", contentType: "image/png" };
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { fileType: "webp", contentType: "image/webp" };
  }
  return { fileType: "jpg", contentType: "image/jpeg" };
}

export async function refineImagePromptWithNemotron(params: {
  prompt: string;
  aspectRatio: string;
  signal?: AbortSignal;
}): Promise<{
  refinedPrompt: string;
  inputTokens: number;
  outputTokens: number;
}> {
  const { provider } = resolveActiveProvider();
  if (provider !== "nvidia" || !process.env.NVIDIA_API_KEY) {
    return {
      refinedPrompt: params.prompt,
      inputTokens: 0,
      outputTokens: 0,
    };
  }

  const baseUrl = (
    process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1"
  ).replace(/\/+$/, "");
  const model =
    process.env.NVIDIA_MODEL_PRO || "nvidia/nemotron-3-ultra-550b-a55b";

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content:
              "You refine user prompts into concise, vivid, safe text-to-image prompts (under 80 words). Return ONLY the refined prompt text with no quotes or preamble.",
          },
          {
            role: "user",
            content: `Aspect ratio: ${params.aspectRatio}. Prompt: ${params.prompt}`,
          },
        ],
        max_tokens: 240,
        temperature: 0.4,
        stream: false,
      }),
      signal: params.signal,
    });

    if (!res.ok) {
      return { refinedPrompt: params.prompt, inputTokens: 0, outputTokens: 0 };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const raw = (data.choices?.[0]?.message?.content ?? "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .trim();

    return {
      refinedPrompt: raw || params.prompt,
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
    };
  } catch {
    return { refinedPrompt: params.prompt, inputTokens: 0, outputTokens: 0 };
  }
}

const ASPECT_DIMENSIONS: Record<string, { width: number; height: number }> = {
  "1:1": { width: 1024, height: 1024 },
  "16:9": { width: 1344, height: 768 },
  "9:16": { width: 768, height: 1344 },
};

export async function generateImageFromProvider(params: {
  prompt: string;
  negativePrompt?: string;
  aspectRatio: "1:1" | "16:9" | "9:16";
  signal?: AbortSignal;
}): Promise<{
  bytes: Buffer;
  fileType: "png" | "jpg" | "webp";
  contentType: string;
  provider: ImageProviderKind;
  model: string;
}> {
  const cfg = resolveImageConfig();
  const apiKey = process.env.IMAGE_API_KEY;
  if (!cfg.configured || !apiKey || !cfg.baseUrl || !cfg.model) {
    throw new Error(
      "Image Studio is not configured. Set IMAGE_PROVIDER and IMAGE_API_KEY on the server."
    );
  }

  const dims = ASPECT_DIMENSIONS[params.aspectRatio] ?? ASPECT_DIMENSIONS["1:1"];

  if (cfg.provider === "nvidia") {
    const isFlux = cfg.model.toLowerCase().includes("flux");
    const payload = isFlux
      ? {
          prompt: params.prompt,
          mode: "base",
          cfg_scale: 3.5,
          width: dims.width,
          height: dims.height,
          seed: 0,
          steps: 30,
        }
      : {
          prompt: params.prompt,
          ...(params.negativePrompt
            ? { negative_prompt: params.negativePrompt }
            : {}),
          aspect_ratio: params.aspectRatio,
          cfg_scale: 5,
          seed: 0,
          steps: 35,
          output_format: "png",
        };

    const res = await fetch(`${cfg.baseUrl}/${cfg.model}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: params.signal,
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          "Image provider authentication failed (401). Verify IMAGE_API_KEY."
        );
      }
      if (res.status === 402) {
        throw new Error(
          "NVIDIA image inference credits exhausted (402). Check your build.nvidia.com quota."
        );
      }
      if (res.status === 422 || res.status === 400) {
        throw new Error(
          "Image prompt was rejected by provider safety or parameter checks."
        );
      }
      if (res.status === 429) {
        throw new Error(
          "Image provider rate limit reached (429). Please retry shortly."
        );
      }
      throw new Error(`NVIDIA image API failed (${res.status}).`);
    }

    const json = (await res.json()) as {
      artifacts?: Array<{ base64?: string }>;
      b64_json?: string;
      data?: Array<{ b64_json?: string }>;
    };
    const b64 =
      json.artifacts?.[0]?.base64 ||
      json.b64_json ||
      json.data?.[0]?.b64_json;

    if (!b64) {
      throw new Error("Image provider returned no image artifact.");
    }

    const bytes = Buffer.from(b64, "base64");
    const fmt = detectImageFormat(bytes);
    return {
      bytes,
      fileType: fmt.fileType,
      contentType: fmt.contentType,
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Stability AI v2beta multipart form endpoint
  const form = new FormData();
  form.append("prompt", params.prompt);
  if (params.negativePrompt) {
    form.append("negative_prompt", params.negativePrompt);
  }
  form.append("aspect_ratio", params.aspectRatio);
  form.append("output_format", "png");

  const res = await fetch(`${cfg.baseUrl}/${cfg.model}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "image/*",
    },
    body: form,
    signal: params.signal,
  });

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        "Stability API authentication failed (401). Verify IMAGE_API_KEY."
      );
    }
    if (res.status === 429) {
      throw new Error("Stability API rate limit reached (429).");
    }
    throw new Error(`Stability API request failed (${res.status}).`);
  }

  const bytes = Buffer.from(await res.arrayBuffer());
  const fmt = detectImageFormat(bytes);
  return {
    bytes,
    fileType: fmt.fileType,
    contentType: fmt.contentType,
    provider: cfg.provider,
    model: cfg.model,
  };
}
