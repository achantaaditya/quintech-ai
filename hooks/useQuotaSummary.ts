"use client";

import { useCallback, useEffect, useState } from "react";
import type { GuestQuotaStatus } from "@/lib/quota/guest";
import type { DashboardSummary, FeatureQuotaSummary } from "@/lib/quota/summary";

interface UseQuotaSummaryOptions {
  isGuest?: boolean;
  guestDefaults?: {
    dailyLimit: number;
    maxMessageChars: number;
    maxTokens: number;
  };
}

export function useQuotaSummary(options: UseQuotaSummaryOptions = {}) {
  const { isGuest = false, guestDefaults } = options;

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [guestQuota, setGuestQuota] = useState<GuestQuotaStatus | null>(() =>
    isGuest && guestDefaults
      ? {
          dailyLimit: guestDefaults.dailyLimit,
          dailyUsed: 0,
          dailyRemaining: guestDefaults.dailyLimit,
          maxMessageChars: guestDefaults.maxMessageChars,
          maxTokens: guestDefaults.maxTokens,
        }
      : null
  );
  const [isLoading, setIsLoading] = useState(true);

  const refreshQuota = useCallback(async () => {
    try {
      if (isGuest) {
        const res = await fetch("/api/chat/guest", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          enabled?: boolean;
          quota?: GuestQuotaStatus;
        };
        if (data.quota) {
          setGuestQuota(data.quota);
        }
        return;
      }

      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as DashboardSummary;
      setSummary(data);
    } catch {
      // ignore transient refresh failure
    } finally {
      setIsLoading(false);
    }
  }, [isGuest]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        if (isGuest) {
          const res = await fetch("/api/chat/guest", { cache: "no-store" });
          if (!res.ok || cancelled) return;
          const data = (await res.json()) as {
            enabled?: boolean;
            quota?: GuestQuotaStatus;
          };
          if (!cancelled && data.quota) {
            setGuestQuota(data.quota);
          }
          return;
        }

        const res = await fetch("/api/dashboard", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as DashboardSummary;
        if (!cancelled) setSummary(data);
      } catch {
        // ignore transient initial load error
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [isGuest]);

  const chatQuota: FeatureQuotaSummary | null = isGuest
    ? null
    : summary?.quotas.find((q) => q.feature === "chat") ?? null;

  return {
    summary,
    chatQuota,
    guestQuota,
    isLoading,
    refreshQuota,
  };
}
