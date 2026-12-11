import { getModelById } from "@/lib/models";
import { QuintechModelId } from "@/lib/types";
import { IncomingMessage, LLMProviderName, SSEChunk, StreamChatOptions } from "./types";

export function resolveActiveProvider(): {
  provider: LLMProviderName;
  configuredProviders: LLMProviderName[];
} {
  const configured: LLMProviderName[] = [];
  if (process.env.GEMINI_API_KEY) configured.push("gemini");
  if (process.env.ANTHROPIC_API_KEY) configured.push("anthropic");
  if (process.env.OPENAI_API_KEY) configured.push("openai");

  const preferred = (process.env.LLM_PROVIDER || "auto").toLowerCase();

  if (preferred === "gemini" && process.env.GEMINI_API_KEY) {
    return { provider: "gemini", configuredProviders: configured };
  }
  if (preferred === "anthropic" && process.env.ANTHROPIC_API_KEY) {
    return { provider: "anthropic", configuredProviders: configured };
  }
  if (preferred === "openai" && process.env.OPENAI_API_KEY) {
    return { provider: "openai", configuredProviders: configured };
  }

  if (configured.length > 0) {
    return { provider: configured[0], configuredProviders: configured };
  }

  return { provider: "demo", configuredProviders: [] };
}

function buildMessageTextWithTextAttachments(msg: IncomingMessage): string {
  const textAttachments = (msg.attachments ?? []).filter((a) => a.textContent);
  if (textAttachments.length === 0) return msg.content;

  const appendix = textAttachments
    .map((a) => `\n\n--- Attached file: ${a.name} ---\n${a.textContent}`)
    .join("");
  return `${msg.content}${appendix}`;
}

function parseBase64DataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function* streamGemini(
  options: StreamChatOptions
): AsyncGenerator<SSEChunk> {
  const apiKey = process.env.GEMINI_API_KEY!;
  const modelConfig = getModelById(options.modelId);
  const geminiModel =
    modelConfig.tier === "fast"
      ? process.env.GEMINI_MODEL_FAST || "gemini-2.5-flash"
      : process.env.GEMINI_MODEL_PRO || "gemini-2.5-pro";

  yield { type: "meta", provider: "gemini", modelLabel: `${modelConfig.name} (${geminiModel})` };

  const contents = options.messages.map((m) => {
    const parts: Array<Record<string, unknown>> = [
      { text: buildMessageTextWithTextAttachments(m) },
    ];
    for (const att of m.attachments ?? []) {
      if (att.dataUrl) {
        const parsed = parseBase64DataUrl(att.dataUrl);
        if (parsed) {
          parts.push({
            inlineData: { mimeType: parsed.mimeType, data: parsed.data },
          });
        }
      }
    }
    return {
      role: m.role === "assistant" ? "model" : "user",
      parts,
    };
  });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    geminiModel
  )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: modelConfig.systemPrompt }] },
      contents,
    }),
    signal: options.signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "Gemini upstream error");
    throw new Error(`Gemini error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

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
      try {
        const parsed = JSON.parse(jsonStr);
        const parts = parsed?.candidates?.[0]?.content?.parts;
        if (Array.isArray(parts)) {
          for (const part of parts) {
            if (typeof part?.text === "string" && part.text.length > 0) {
              yield { type: "delta", text: part.text };
            }
          }
        }
      } catch {
        // Ignore partial JSON frames
      }
    }
  }
}

async function* streamAnthropic(
  options: StreamChatOptions
): AsyncGenerator<SSEChunk> {
  const apiKey = process.env.ANTHROPIC_API_KEY!;
  const modelConfig = getModelById(options.modelId);
  const claudeModel =
    modelConfig.tier === "fast"
      ? process.env.ANTHROPIC_MODEL_FAST || "claude-3-5-haiku-latest"
      : process.env.ANTHROPIC_MODEL_PRO || "claude-3-7-sonnet-latest";

  yield { type: "meta", provider: "anthropic", modelLabel: `${modelConfig.name} (${claudeModel})` };

  const messages = options.messages.map((m) => {
    const contentBlocks: Array<Record<string, unknown>> = [];
    for (const att of m.attachments ?? []) {
      if (att.dataUrl) {
        const parsed = parseBase64DataUrl(att.dataUrl);
        if (parsed) {
          contentBlocks.push({
            type: "image",
            source: {
              type: "base64",
              media_type: parsed.mimeType,
              data: parsed.data,
            },
          });
        }
      }
    }
    contentBlocks.push({
      type: "text",
      text: buildMessageTextWithTextAttachments(m),
    });
    return {
      role: m.role,
      content: contentBlocks,
    };
  });

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: claudeModel,
      max_tokens: 4096,
      system: modelConfig.systemPrompt,
      messages,
      stream: true,
    }),
    signal: options.signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "Anthropic upstream error");
    throw new Error(`Anthropic error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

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
      if (!jsonStr) continue;
      try {
        const event = JSON.parse(jsonStr);
        if (
          event.type === "content_block_delta" &&
          event.delta?.type === "text_delta" &&
          typeof event.delta.text === "string"
        ) {
          yield { type: "delta", text: event.delta.text };
        }
      } catch {
        // Ignore partial frames
      }
    }
  }
}

async function* streamOpenAI(
  options: StreamChatOptions
): AsyncGenerator<SSEChunk> {
  const apiKey = process.env.OPENAI_API_KEY!;
  const modelConfig = getModelById(options.modelId);
  const openaiModel =
    modelConfig.tier === "fast"
      ? process.env.OPENAI_MODEL_FAST || "gpt-4o-mini"
      : process.env.OPENAI_MODEL_PRO || "gpt-4o";

  yield { type: "meta", provider: "openai", modelLabel: `${modelConfig.name} (${openaiModel})` };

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

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: openaiModel,
      messages,
      stream: true,
    }),
    signal: options.signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "OpenAI upstream error");
    throw new Error(`OpenAI error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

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
      try {
        const parsed = JSON.parse(jsonStr);
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          yield { type: "delta", text: delta };
        }
      } catch {
        // Ignore partial frames
      }
    }
  }
}

function buildDemoReply(messages: IncomingMessage[], modelId: QuintechModelId): string {
  const last = messages[messages.length - 1];
  const prompt = last?.content ?? "";
  const lower = prompt.toLowerCase();
  const model = getModelById(modelId);
  const attachments = last?.attachments ?? [];

  const attachmentNote =
    attachments.length > 0
      ? `\n\n> **Attached Context Detected:** ${attachments
          .map((a) => `\`${a.name}\``)
          .join(", ")}. In live provider mode, images and source excerpts are forwarded directly to your configured multimodal LLM.`
      : "";

  if (lower.includes("shader") || lower.includes("glsl") || lower.includes("fresnel")) {
    return `### Iridescent Cosmic Fresnel Shader

Here is a clean GLSL fragment shader crafted by **${model.name}** for a cosmic plasma core with royal violet, electric cyan, and gold highlights:

\`\`\`glsl
uniform float uTime;
varying vec3 vNormal;
varying vec3 vViewPos;

void main() {
  vec3 normal = normalize(vNormal);
  vec3 viewDir = normalize(vViewPos);
  float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.5);

  vec3 violet = vec3(0.486, 0.227, 0.929);
  vec3 cyan   = vec3(0.024, 0.714, 0.831);
  vec3 gold   = vec3(0.961, 0.620, 0.043);

  float wave = sin(uTime * 1.4 + normal.y * 4.0) * 0.5 + 0.5;
  vec3 base = mix(violet, cyan, wave);
  vec3 finalColor = mix(base, gold, fresnel * 0.45) + cyan * fresnel * 1.15;

  gl_FragColor = vec4(finalColor, 0.96);
}
\`\`\`

| Uniform | Purpose | Suggested Range |
| --- | --- | --- |
| \`uTime\` | Drives harmonic energy bands | Continuous seconds |
| \`fresnel\` | Rim luminescence intensity | Power \`2.0\` – \`3.2\` |

*Running in **Quintech Demo Core** because no external LLM API key is configured in \`.env.local\`.*${attachmentNote}`;
  }

  if (lower.includes("sse") || lower.includes("stream") || lower.includes("next.js")) {
    return `### Streaming LLM Architecture in Next.js App Router

For **${model.name}**, **Server-Sent Events (SSE)** over standard \`fetch\` + \`ReadableStream\` offers the cleanest balance of simplicity, edge/Node compatibility, and zero-dependency resilience:

| Pattern | Latency | Bidirectional | Ideal Use Case |
| --- | --- | --- | --- |
| **SSE (\`text/event-stream\`)** | Very Low | Server → Client | Token streaming, AI chat, telemetry |
| **WebSockets** | Ultra Low | Full Duplex | Multiplayer 3D, real-time audio |
| **Server Actions** | Medium | Request/Response | Mutations and form submissions |

\`\`\`ts
export async function POST(req: Request) {
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(new TextEncoder().encode("data: {\\"type\\":\\"done\\"}\\n\\n"));
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
  });
}
\`\`\`

Add \`GEMINI_API_KEY\`, \`ANTHROPIC_API_KEY\`, or \`OPENAI_API_KEY\` to \`.env.local\` to switch this response stream to a live foundation model without touching client code.${attachmentNote}`;
  }

  return `### Greetings from **QUINTECH AI** (${model.name})

I received your prompt:
> "${prompt.slice(0, 180)}${prompt.length > 180 ? "…" : ""}"

Here is a structured synthesis from the **${model.tagline}** engine:

1. **Core Insight** — Your **QUINTECH AI** workspace is live with real-time 3D WebGL core reactivity: notice how the cosmic orb transitions from *thinking* gold-violet flux into *streaming* cyan harmonic ripples as tokens arrive.
2. **Provider-Agnostic Ready** — This route (\`/api/chat\`) automatically routes to **Google Gemini**, **Anthropic Claude**, or **OpenAI** based solely on server environment variables (\`LLM_PROVIDER\`, \`GEMINI_API_KEY\`, \`ANTHROPIC_API_KEY\`, \`OPENAI_API_KEY\`).
3. **Interactive Capabilities** — Try attaching an image or code file, using Voice Input, editing this conversation's messages, or pressing \`Ctrl+K\` / \`⌘K\` to jump between sessions.

\`\`\`json
{
  "engine": "${model.id}",
  "status": "streaming_verified",
  "mode": "Quintech Demo Core (set API key in .env.local for live LLM)"
}
\`\`\`${attachmentNote}`;
}

async function* streamDemo(
  options: StreamChatOptions
): AsyncGenerator<SSEChunk> {
  const model = getModelById(options.modelId);
  yield { type: "meta", provider: "demo", modelLabel: `${model.name} (Demo Core)` };

  // Brief realistic thinking pause so users see the 3D core "thinking" state
  await new Promise((resolve) => setTimeout(resolve, 450));

  const fullText = buildDemoReply(options.messages, options.modelId);
  const tokens = fullText.match(/(\S+\s*|\n+)/g) ?? [fullText];

  for (const token of tokens) {
    if (options.signal.aborted) return;
    yield { type: "delta", text: token };
    await new Promise((resolve) =>
      setTimeout(resolve, model.tier === "fast" ? 14 : 22)
    );
  }
}

export async function* streamLLMResponse(
  options: StreamChatOptions
): AsyncGenerator<SSEChunk> {
  const { provider } = resolveActiveProvider();

  try {
    if (provider === "gemini") {
      yield* streamGemini(options);
    } else if (provider === "anthropic") {
      yield* streamAnthropic(options);
    } else if (provider === "openai") {
      yield* streamOpenAI(options);
    } else {
      yield* streamDemo(options);
    }
    yield { type: "done" };
  } catch (err) {
    if (options.signal.aborted) return;
    const message =
      err instanceof Error ? err.message : "An unexpected streaming error occurred.";
    yield { type: "error", message };
  }
}
