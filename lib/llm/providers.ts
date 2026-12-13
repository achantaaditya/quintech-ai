import { getModelById } from "@/lib/models";
import { QuintechModelId } from "@/lib/types";
import { streamNvidia } from "./nvidia";
import {
  IncomingMessage,
  LLMProviderName,
  SSEChunk,
  StreamChatOptions,
} from "./types";

export function resolveActiveProvider(): {
  provider: LLMProviderName;
  configuredProviders: LLMProviderName[];
} {
  if (process.env.NVIDIA_API_KEY) {
    return { provider: "nvidia", configuredProviders: ["nvidia"] };
  }

  return { provider: "demo", configuredProviders: [] };
}

function buildDemoReply(
  messages: IncomingMessage[],
  modelId: QuintechModelId
): string {
  const last = messages[messages.length - 1];
  const prompt = last?.content ?? "";
  const lower = prompt.toLowerCase();
  const model = getModelById(modelId);
  const attachments = last?.attachments ?? [];

  const attachmentNote =
    attachments.length > 0
      ? `\n\n> **Attached Context Detected:** ${attachments
          .map((a) => `\`${a.name}\``)
          .join(", ")}. When \`NVIDIA_API_KEY\` is configured, attached text and source excerpts are forwarded directly to NVIDIA Nemotron.`
      : "";

  if (
    lower.includes("shader") ||
    lower.includes("glsl") ||
    lower.includes("fresnel")
  ) {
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

*Running in **Quintech Demo Core** because \`NVIDIA_API_KEY\` is not configured in \`.env.local\`.*${attachmentNote}`;
  }

  if (
    lower.includes("sse") ||
    lower.includes("stream") ||
    lower.includes("next.js")
  ) {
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

Add \`NVIDIA_API_KEY\` to \`.env.local\` to switch this response stream to **NVIDIA Nemotron** without touching client code.${attachmentNote}`;
  }

  return `### Greetings from **QUINTECH AI** (${model.name})

I received your prompt:
> "${prompt.slice(0, 180)}${prompt.length > 180 ? "…" : ""}"

Here is a structured synthesis from the **${model.tagline}** engine:

1. **Core Insight** — Your **QUINTECH AI** workspace is live with real-time 3D WebGL core reactivity: notice how the cosmic orb transitions from *thinking* gold-violet flux into *streaming* cyan harmonic ripples as tokens arrive.
2. **NVIDIA Nemotron Ready** — This route (\`/api/chat\`) connects directly to **NVIDIA Nemotron** via server-side environment variables (\`NVIDIA_API_KEY\`, \`NVIDIA_MODEL_PRO\`, \`NVIDIA_MODEL_FAST\`).
3. **Interactive Capabilities** — Try attaching a code or text file, using Voice Input, editing this conversation's messages, or pressing \`Ctrl+K\` / \`⌘K\` to jump between sessions.

\`\`\`json
{
  "engine": "${model.id}",
  "status": "streaming_verified",
  "mode": "Quintech Demo Core (set NVIDIA_API_KEY in .env.local for NVIDIA Nemotron)"
}
\`\`\`${attachmentNote}`;
}

async function* streamDemo(
  options: StreamChatOptions
): AsyncGenerator<SSEChunk> {
  const model = getModelById(options.modelId);
  yield {
    type: "meta",
    provider: "demo",
    modelLabel: `${model.name} (Demo Core)`,
  };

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
    if (provider === "nvidia") {
      yield* streamNvidia(options);
    } else if (process.env.NODE_ENV === "production") {
      yield {
        type: "error",
        message: "Service not configured: NVIDIA_API_KEY is missing on the server.",
      };
      return;
    } else {
      yield* streamDemo(options);
    }
    yield { type: "done" };
  } catch (err) {
    if (options.signal.aborted) return;
    const message =
      err instanceof Error
        ? err.message
        : "An unexpected streaming error occurred.";
    yield { type: "error", message };
  }
}
