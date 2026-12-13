import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { QuotaFeature } from "./service";

export interface FeatureQuotaSummary {
  feature: QuotaFeature;
  label: string;
  enabled: boolean;
  dailyLimit: number;
  dailyUsed: number;
  dailyReserved: number;
  dailyRemaining: number;
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyReserved: number;
  monthlyRemaining: number;
  limitReached: boolean;
}

export interface DashboardSummary {
  profile: {
    id: string;
    email: string;
    fullName: string;
    avatarUrl: string | null;
    preferredModel: string;
    plan: string;
    planDisplayName: string;
    planDescription: string;
    status: "active" | "suspended";
    createdAt: string;
  };
  tokenStats: {
    totalInputTokens: number;
    totalOutputTokens: number;
    totalRequests: number;
  };
  quotas: FeatureQuotaSummary[];
  recentConversations: Array<{
    id: string;
    title: string;
    modelId: string;
    updatedAt: string;
  }>;
  recentFiles: Array<{
    id: string;
    fileName: string;
    fileType: string;
    generationType: string;
    fileSize: number;
    createdAt: string;
  }>;
}

const FEATURE_META: Array<{ key: QuotaFeature; label: string }> = [
  { key: "chat", label: "Nemotron Chat" },
  { key: "pdf", label: "PDF Studio" },
  { key: "docx", label: "Document (DOCX)" },
  { key: "xlsx", label: "Spreadsheet (XLSX)" },
  { key: "pptx", label: "Presentation (PPTX)" },
  { key: "image", label: "Image Studio" },
  { key: "upload", label: "File Analysis" },
];

function getUtcPeriodStarts(): { dayStart: string; monthStart: string } {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return {
    dayStart: `${y}-${m}-${d}`,
    monthStart: `${y}-${m}-01`,
  };
}

export async function getUserDashboardSummary(
  userId: string
): Promise<DashboardSummary | null> {
  const admin = getSupabaseAdminClient();
  if (!admin) return null;

  const { dayStart, monthStart } = getUtcPeriodStarts();

  const [profileRes, subRes, convRes, fileRes, counterRes, eventRes] =
    await Promise.all([
      admin
        .from("profiles")
        .select(
          "id, email, full_name, avatar_url, preferred_model, plan, status, created_at"
        )
        .eq("id", userId)
        .maybeSingle(),
      admin
        .from("user_subscriptions")
        .select("plan_name, status, expires_at")
        .eq("user_id", userId)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin
        .from("conversations")
        .select("id, title, model_id, updated_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(8),
      admin
        .from("generated_files")
        .select("id, file_name, file_type, generation_type, file_size, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(8),
      admin
        .from("usage_counters")
        .select("feature, period_type, period_start, used, reserved")
        .eq("user_id", userId)
        .or(
          `and(period_type.eq.day,period_start.eq.${dayStart}),and(period_type.eq.month,period_start.eq.${monthStart})`
        ),
      admin
        .from("usage_events")
        .select("input_tokens, output_tokens, status")
        .eq("user_id", userId)
        .eq("status", "success")
        .order("created_at", { ascending: false })
        .limit(500),
    ]);

  const profileRow = profileRes.data;
  if (!profileRow) return null;

  const activeSub = subRes.data;
  const subValid =
    activeSub &&
    (!activeSub.expires_at || new Date(activeSub.expires_at) > new Date());
  const effectivePlan = subValid ? activeSub.plan_name : profileRow.plan;

  const [planRes, limitsRes] = await Promise.all([
    admin
      .from("plans")
      .select("name, display_name, description")
      .eq("name", effectivePlan)
      .maybeSingle(),
    admin
      .from("plan_limits")
      .select("feature, daily_limit, monthly_limit, enabled")
      .eq("plan_name", effectivePlan),
  ]);

  const limitsByFeature = new Map<
    string,
    { daily: number; monthly: number; enabled: boolean }
  >();
  for (const row of limitsRes.data ?? []) {
    limitsByFeature.set(row.feature, {
      daily: row.daily_limit,
      monthly: row.monthly_limit,
      enabled: row.enabled,
    });
  }

  const counterMap = new Map<string, { used: number; reserved: number }>();
  for (const row of counterRes.data ?? []) {
    counterMap.set(`${row.feature}:${row.period_type}`, {
      used: row.used,
      reserved: row.reserved,
    });
  }

  const quotas: FeatureQuotaSummary[] = FEATURE_META.map(({ key, label }) => {
    const limit = limitsByFeature.get(key) ?? {
      daily: 0,
      monthly: 0,
      enabled: false,
    };
    const day = counterMap.get(`${key}:day`) ?? { used: 0, reserved: 0 };
    const month = counterMap.get(`${key}:month`) ?? { used: 0, reserved: 0 };

    const dailyRemaining = Math.max(0, limit.daily - day.used - day.reserved);
    const monthlyRemaining = Math.max(
      0,
      limit.monthly - month.used - month.reserved
    );

    return {
      feature: key,
      label,
      enabled: limit.enabled,
      dailyLimit: limit.daily,
      dailyUsed: day.used,
      dailyReserved: day.reserved,
      dailyRemaining,
      monthlyLimit: limit.monthly,
      monthlyUsed: month.used,
      monthlyReserved: month.reserved,
      monthlyRemaining,
      limitReached:
        !limit.enabled || dailyRemaining === 0 || monthlyRemaining === 0,
    };
  });

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  const events = eventRes.data ?? [];
  for (const ev of events) {
    totalInputTokens += ev.input_tokens ?? 0;
    totalOutputTokens += ev.output_tokens ?? 0;
  }

  return {
    profile: {
      id: profileRow.id,
      email: profileRow.email ?? "",
      fullName: profileRow.full_name ?? "",
      avatarUrl: profileRow.avatar_url ?? null,
      preferredModel: profileRow.preferred_model ?? "quintech-pro",
      plan: effectivePlan,
      planDisplayName: planRes.data?.display_name ?? effectivePlan.toUpperCase(),
      planDescription: planRes.data?.description ?? "",
      status: profileRow.status === "suspended" ? "suspended" : "active",
      createdAt: profileRow.created_at,
    },
    tokenStats: {
      totalInputTokens,
      totalOutputTokens,
      totalRequests: events.length,
    },
    quotas,
    recentConversations: (convRes.data ?? []).map((c) => ({
      id: c.id,
      title: c.title,
      modelId: c.model_id,
      updatedAt: c.updated_at,
    })),
    recentFiles: (fileRes.data ?? []).map((f) => ({
      id: f.id,
      fileName: f.file_name,
      fileType: f.file_type,
      generationType: f.generation_type,
      fileSize: f.file_size,
      createdAt: f.created_at,
    })),
  };
}
