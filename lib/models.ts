import { QuintechModel, QuintechModelId } from "./types";

export const QUINTECH_MODELS: QuintechModel[] = [
  {
    id: "quintech-pro",
    name: "Quintech Pro",
    tagline: "Deep Cosmic Reasoning",
    description:
      "Flagship intelligence for complex architecture, synthesis, research, and precision engineering.",
    tier: "pro",
    badge: "Flagship",
    accentColor: "#8B5CF6",
    systemPrompt:
      "You are QUINTECH AI (Quintech Pro), a flagship cosmic-grade intelligence crafted by Quintech Technologies. Be insightful, clear, well-structured, and deeply helpful. Format technical explanations with clean Markdown, tables when comparing options, and well-commented code blocks.",
  },
  {
    id: "quintech-fast",
    name: "Quintech Fast",
    tagline: "Hyper-Velocity Synthesis",
    description:
      "Near-instantaneous responses optimized for rapid ideation, drafting, and everyday flow.",
    tier: "fast",
    badge: "Swift",
    accentColor: "#06B6D4",
    systemPrompt:
      "You are QUINTECH AI (Quintech Fast), a high-velocity intelligence built by Quintech Technologies. Deliver crisp, accurate, direct answers with clean Markdown formatting.",
  },
  {
    id: "quintech-architect",
    name: "Quintech Architect",
    tagline: "Systems & Code Mastery",
    description:
      "Tuned for full-stack software engineering, distributed systems, shaders, and UI craft.",
    tier: "pro",
    badge: "Code",
    accentColor: "#38BDF8",
    systemPrompt:
      "You are QUINTECH AI (Quintech Architect), a principal systems and software architect persona built by Quintech Technologies. Provide production-ready code, explicit edge-case handling, and clean architectural diagrams or tables.",
  },
  {
    id: "quintech-oracle",
    name: "Quintech Oracle",
    tagline: "Creative & Strategic Vision",
    description:
      "Elevated voice for product strategy, narrative design, and first-principles exploration.",
    tier: "pro",
    badge: "Vision",
    accentColor: "#F59E0B",
    systemPrompt:
      "You are QUINTECH AI (Quintech Oracle), a strategic and creative intelligence built by Quintech Technologies. Combine first-principles clarity with evocative, memorable insight.",
  },
];

export function getModelById(id: QuintechModelId | string): QuintechModel {
  return QUINTECH_MODELS.find((m) => m.id === id) ?? QUINTECH_MODELS[0];
}

export interface SuggestedPrompt {
  id: string;
  category: string;
  title: string;
  prompt: string;
  accent: "violet" | "cyan" | "gold";
}

export const SUGGESTED_PROMPTS: SuggestedPrompt[] = [
  {
    id: "architecture",
    category: "System Design",
    title: "Architect a real-time 3D multiplayer engine",
    prompt:
      "Design a scalable WebRTC + WebGPU architecture for a real-time collaborative 3D workspace. Include state synchronization, authority model, and a clean Mermaid diagram or table.",
    accent: "violet",
  },
  {
    id: "shader",
    category: "Creative Code",
    title: "Write an iridescent Fresnel GLSL shader",
    prompt:
      "Write a GLSL vertex and fragment shader for a cosmic energy orb with animated 3D simplex noise, Fresnel rim lighting, and royal violet-to-cyan color shifting.",
    accent: "cyan",
  },
  {
    id: "strategy",
    category: "Product Strategy",
    title: "Craft a flagship AI product launch narrative",
    prompt:
      "Help me structure a keynote product narrative for an AI spatial computing platform. Give me a 5-act arc, memorable headline concepts, and demo moments.",
    accent: "gold",
  },
  {
    id: "analysis",
    category: "Deep Analysis",
    title: "Compare Next.js App Router streaming patterns",
    prompt:
      "Compare Server-Sent Events (SSE), WebSockets, and Server Actions for streaming LLM token responses in Next.js App Router. Include a comparison table and production checklist.",
    accent: "violet",
  },
];
