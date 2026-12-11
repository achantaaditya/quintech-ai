import { resolveActiveProvider } from "@/lib/llm/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  const { provider, configuredProviders } = resolveActiveProvider();
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  return Response.json({
    ok: true,
    brand: "QUINTECH AI",
    activeProvider: provider,
    configuredProviders,
    nvidiaConfigured: Boolean(process.env.NVIDIA_API_KEY),
    supabaseConfigured,
  });
}
