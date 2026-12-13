"use client";

import { useCallback, useEffect, useState } from "react";
import type { DashboardSummary, FeatureQuotaSummary } from "@/lib/quota/summary";

export function useQuotaSummary() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshQuota = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as DashboardSummary;
      setSummary(data);
    } catch {
      // ignore transient refresh failure
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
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
  }, []);

  const chatQuota: FeatureQuotaSummary | null =
    summary?.quotas.find((q) => q.feature === "chat") ?? null;

  return {
    summary,
    chatQuota,
    isLoading,
    refreshQuota,
  };
}
