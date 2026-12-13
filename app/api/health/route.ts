import { resolveActiveProvider } from "@/lib/llm/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  const { provider, configuredProviders } = resolveActiveProvider();
  const nvidiaConfigured = Boolean(process.env.NVIDIA_API_KEY);
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const unconfiguredInProd =
    process.env.NODE_ENV === "production" && !nvidiaConfigured;

  return Response.json(
    {
      ok: !unconfiguredInProd,
      brand: "QUINTECH AI",
      activeProvider: unconfiguredInProd ? "unconfigured" : provider,
      configuredProviders,
      nvidiaConfigured,
      supabaseConfigured,
      models: {
        pro: process.env.NVIDIA_MODEL_PRO || "nvidia/nemotron-3-ultra-550b-a55b",
        fast: process.env.NVIDIA_MODEL_FAST || "nvidia/nemotron-3-super-120b-a12b",
      },
    },
    { status: unconfiguredInProd ? 503 : 200 }
  );
}
