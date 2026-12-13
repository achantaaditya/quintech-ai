import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export type QuotaFeature =
  | "chat"
  | "image"
  | "pdf"
  | "docx"
  | "xlsx"
  | "pptx"
  | "upload";

export interface QuotaReservationResult {
  allowed: boolean;
  reservationId?: string;
  code?: string;
  message?: string;
  plan?: string;
  dailyLimit?: number;
  dailyUsed?: number;
  dailyReserved?: number;
  monthlyLimit?: number;
  monthlyUsed?: number;
  monthlyReserved?: number;
}

export async function reserveFeatureUsage(
  userId: string,
  feature: QuotaFeature,
  units = 1
): Promise<QuotaReservationResult> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      allowed: false,
      code: "QUOTA_SERVICE_UNCONFIGURED",
      message:
        "Quota service is not configured on the server (missing SUPABASE_SERVICE_ROLE_KEY).",
    };
  }

  const { data, error } = await admin.rpc("reserve_usage", {
    p_user_id: userId,
    p_feature: feature,
    p_units: units,
  });

  if (error || !data) {
    return {
      allowed: false,
      code: "QUOTA_RPC_ERROR",
      message: "Unable to verify your usage quota right now. Please try again.",
    };
  }

  const res = data as Record<string, unknown>;
  return {
    allowed: Boolean(res.allowed),
    reservationId:
      typeof res.reservation_id === "string" ? res.reservation_id : undefined,
    code: typeof res.code === "string" ? res.code : undefined,
    message: typeof res.message === "string" ? res.message : undefined,
    plan: typeof res.plan === "string" ? res.plan : undefined,
    dailyLimit:
      typeof res.daily_limit === "number" ? res.daily_limit : undefined,
    dailyUsed: typeof res.daily_used === "number" ? res.daily_used : undefined,
    dailyReserved:
      typeof res.daily_reserved === "number" ? res.daily_reserved : undefined,
    monthlyLimit:
      typeof res.monthly_limit === "number" ? res.monthly_limit : undefined,
    monthlyUsed:
      typeof res.monthly_used === "number" ? res.monthly_used : undefined,
    monthlyReserved:
      typeof res.monthly_reserved === "number"
        ? res.monthly_reserved
        : undefined,
  };
}

export async function commitFeatureUsage(
  reservationId: string,
  details: {
    provider: string;
    model?: string;
    inputTokens: number;
    outputTokens: number;
  }
): Promise<void> {
  const admin = getSupabaseAdminClient();
  if (!admin) return;

  await admin.rpc("commit_usage", {
    p_reservation_id: reservationId,
    p_provider: details.provider,
    p_model: details.model ?? null,
    p_input_tokens: Math.max(0, Math.floor(details.inputTokens)),
    p_output_tokens: Math.max(0, Math.floor(details.outputTokens)),
  });
}

export async function releaseFeatureUsage(
  reservationId: string,
  details: {
    provider?: string;
    model?: string;
    errorCode?: string;
    status?: "refunded" | "failed";
  } = {}
): Promise<void> {
  const admin = getSupabaseAdminClient();
  if (!admin) return;

  await admin.rpc("release_usage", {
    p_reservation_id: reservationId,
    p_provider: details.provider ?? "nvidia",
    p_model: details.model ?? null,
    p_error_code: details.errorCode ?? "REQUEST_FAILED",
    p_status: details.status ?? "refunded",
  });
}
