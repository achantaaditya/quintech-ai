import { getSupabaseAdminClient } from "@/lib/supabase/admin";

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, MemoryBucket>();

function checkMemoryBurstLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  if (memoryStore.size > 1000) {
    for (const [k, v] of memoryStore.entries()) {
      if (v.resetAt <= now) memoryStore.delete(k);
    }
  }

  const existing = memoryStore.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    memoryStore.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Durable Postgres-backed burst rate limiter (per-IP and per-user).
 * Falls back to in-memory limiting only when SUPABASE_SERVICE_ROLE_KEY is unset in dev.
 */
export async function checkBurstRateLimit(params: {
  ip: string;
  userId?: string;
  scope?: string;
}): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const maxRequests = Number(process.env.RATE_LIMIT_MAX_REQUESTS || 30);
  const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
  const scope = params.scope || "api";

  const keys = [`${scope}:ip:${params.ip}`];
  if (params.userId) {
    keys.push(`${scope}:user:${params.userId}`);
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    for (const key of keys) {
      const res = checkMemoryBurstLimit(key, maxRequests, windowMs);
      if (!res.allowed) return res;
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  for (const key of keys) {
    const { data, error } = await admin.rpc("check_burst_rate_limit", {
      p_bucket_key: key,
      p_max_requests: maxRequests,
      p_window_ms: windowMs,
    });

    if (error || !data) {
      // Fail open to memory guard rather than crashing valid requests on transient DB blip
      const fallback = checkMemoryBurstLimit(key, maxRequests, windowMs);
      if (!fallback.allowed) return fallback;
      continue;
    }

    const row = data as { allowed?: boolean; retry_after_seconds?: number };
    if (!row.allowed) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Number(row.retry_after_seconds || 1)),
      };
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}
