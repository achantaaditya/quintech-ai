import { requireAdminApi } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.errorResponse) return auth.errorResponse;

  const admin = getSupabaseAdminClient();

  // 1. NVIDIA Reachability check (non-billable /models ping)
  let nvidiaHealth: {
    ok: boolean;
    configured: boolean;
    latencyMs: number | null;
    detail: string;
  } = {
    ok: false,
    configured: Boolean(process.env.NVIDIA_API_KEY),
    latencyMs: null,
    detail: "NVIDIA_API_KEY is not set",
  };

  if (process.env.NVIDIA_API_KEY) {
    const start = Date.now();
    const baseUrl = (
      process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1"
    ).replace(/\/+$/, "");
    try {
      const res = await fetch(`${baseUrl}/models`, {
        headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}` },
        signal: AbortSignal.timeout(5000),
      });
      const latencyMs = Date.now() - start;
      nvidiaHealth = {
        ok: res.ok,
        configured: true,
        latencyMs,
        detail: res.ok ? `Reachable (HTTP ${res.status})` : `HTTP ${res.status}`,
      };
    } catch (err) {
      nvidiaHealth = {
        ok: false,
        configured: true,
        latencyMs: Date.now() - start,
        detail: err instanceof Error ? err.message : "Unreachable",
      };
    }
  }

  // 2. Supabase Postgres check
  let dbHealth: { ok: boolean; latencyMs: number | null; detail: string } = {
    ok: false,
    latencyMs: null,
    detail: "Admin DB client unconfigured",
  };
  if (admin) {
    const start = Date.now();
    const { error } = await admin.from("plans").select("name").limit(1);
    dbHealth = {
      ok: !error,
      latencyMs: Date.now() - start,
      detail: error ? error.message : "Connected",
    };
  }

  // 3. Storage Buckets check
  let storageHealth: {
    ok: boolean;
    buckets: Array<{ name: string; isPrivate: boolean }>;
    detail: string;
  } = {
    ok: false,
    buckets: [],
    detail: "Admin storage client unconfigured",
  };

  if (admin) {
    const { data: buckets, error } = await admin.storage.listBuckets();
    if (error || !buckets) {
      storageHealth = {
        ok: false,
        buckets: [],
        detail: error?.message || "Failed to list storage buckets",
      };
    } else {
      const required = [
        "generated-documents",
        "generated-images",
        "uploaded-documents",
      ];
      const mapped = required.map((name) => {
        const found = buckets.find((b) => b.id === name || b.name === name);
        return { name, isPrivate: Boolean(found && !found.public) };
      });
      storageHealth = {
        ok: mapped.every((m) => m.isPrivate),
        buckets: mapped,
        detail: mapped.every((m) => m.isPrivate)
          ? "All 3 private buckets verified"
          : "One or more private buckets missing or misconfigured",
      };
    }
  }

  return Response.json({
    nvidia: nvidiaHealth,
    supabase: dbHealth,
    storage: storageHealth,
  });
}
