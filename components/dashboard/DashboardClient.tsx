"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Crown,
  Download,
  FileText,
  LogOut,
  MessageSquare,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { CosmicFallback2D } from "@/3d/CosmicFallback2D";
import type { DashboardSummary } from "@/lib/quota/summary";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn, formatBytes, formatRelativeTime } from "@/lib/utils";

interface DashboardClientProps {
  initialSummary: DashboardSummary;
}

export function DashboardClient({ initialSummary }: DashboardClientProps) {
  const router = useRouter();
  const [summary, setSummary] = useState<DashboardSummary>(initialSummary);
  const [refreshing, setRefreshing] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const handleDownloadFile = async (fileId: string) => {
    setFileError(null);
    try {
      const res = await fetch(
        `/api/files/download?id=${encodeURIComponent(fileId)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Unable to generate download link.");
      }
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : "Failed to download file."
      );
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    setFileError(null);
    const res = await fetch(`/api/files/${encodeURIComponent(fileId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setSummary((prev) => ({
        ...prev,
        recentFiles: prev.recentFiles.filter((f) => f.id !== fileId),
      }));
    } else {
      const data = await res.json().catch(() => ({}));
      setFileError(data.error || "Failed to delete file.");
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as DashboardSummary;
        setSummary(data);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    router.replace("/login");
    router.refresh();
  };

  const reachedQuotas = summary.quotas.filter((q) => q.limitReached);
  const totalTokens =
    summary.tokenStats.totalInputTokens + summary.tokenStats.totalOutputTokens;

  return (
    <div className="relative min-h-screen px-4 py-6 sm:px-8">
      <CosmicFallback2D
        view="hero"
        aiStatus="idle"
        theme="cosmic"
        showInChat={false}
      />

      <div className="relative z-10 mx-auto max-w-6xl space-y-6">
        {/* Top Navigation */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Link
              href="/chat"
              className="glass-panel inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-[var(--text-primary)] hover:border-cyan-400/50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Chat</span>
            </Link>

            <Link
              href="/studios"
              className="glass-panel inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Sparkles className="h-3.5 w-3.5 text-violet-400" />
              <span>Studios</span>
            </Link>

            <Link
              href="/account"
              className="glass-panel inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Account Settings</span>
            </Link>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="glass-panel inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-[var(--text-primary)] hover:border-cyan-400/50 cursor-pointer"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
              <span>Refresh Quotas</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="glass-panel inline-flex h-9 items-center gap-1.5 rounded-xl border-rose-500/30 px-3.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Limit Reached Banner */}
        {reachedQuotas.length > 0 && (
          <div
            role="status"
            className="glass-panel-elevated flex items-start gap-3 rounded-2xl border-amber-400/45 bg-amber-500/10 p-4 text-xs text-amber-100"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
            <div>
              <p className="font-semibold text-amber-200">
                Quota Limit Reached ({reachedQuotas.map((q) => q.label).join(", ")})
              </p>
              <p className="mt-0.5 text-amber-100/80">
                Daily quotas reset automatically at 00:00 UTC, and monthly quotas reset on the 1st of each UTC month.
              </p>
            </div>
          </div>
        )}

        {/* Profile & Plan Summary */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="glass-panel-elevated rounded-3xl p-6 lg:col-span-2 flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-400/40 bg-gradient-to-br from-violet-600/40 to-cyan-500/30">
                  <UserIcon className="h-6 w-6 text-cyan-300" />
                </div>
                <div>
                  <h1 className="font-display text-xl font-semibold tracking-wider">
                    {summary.profile.fullName || summary.profile.email}
                  </h1>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {summary.profile.email}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider",
                    summary.profile.plan === "pro"
                      ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                      : "border-violet-400/40 bg-violet-500/15 text-violet-200"
                  )}
                >
                  <Crown className="h-3.5 w-3.5" />
                  {summary.profile.planDisplayName}
                </span>

                <span
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize",
                    summary.profile.status === "active"
                      ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-300"
                      : "border-rose-400/40 bg-rose-500/15 text-rose-300"
                  )}
                >
                  {summary.profile.status}
                </span>
              </div>
            </div>

            {summary.profile.planDescription && (
              <p className="text-xs text-[var(--text-secondary)]">
                {summary.profile.planDescription}
              </p>
            )}
          </div>

          <div className="glass-panel-elevated rounded-3xl p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Token Consumption
              </span>
              <Sparkles className="h-4 w-4 text-cyan-400" />
            </div>

            <div className="my-3">
              <p className="text-2xl font-bold tracking-tight">
                {totalTokens.toLocaleString()}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                across {summary.tokenStats.totalRequests.toLocaleString()} completed requests
              </p>
            </div>

            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] border-t border-[var(--glass-border)] pt-3">
              <span>In: {summary.tokenStats.totalInputTokens.toLocaleString()}</span>
              <span>Out: {summary.tokenStats.totalOutputTokens.toLocaleString()}</span>
            </div>
          </div>
        </section>

        {/* Per-Feature Daily & Monthly Quotas */}
        <section className="glass-panel rounded-3xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold tracking-wider">
              Daily &amp; Monthly Feature Quotas (UTC)
            </h2>
            <span className="text-[11px] text-[var(--text-muted)]">
              Includes active reservations
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {summary.quotas.map((q) => {
              const dayUsedTotal = q.dailyUsed + q.dailyReserved;
              const dayPct =
                q.dailyLimit > 0
                  ? Math.min(100, Math.round((dayUsedTotal / q.dailyLimit) * 100))
                  : 100;
              const monthUsedTotal = q.monthlyUsed + q.monthlyReserved;
              const monthPct =
                q.monthlyLimit > 0
                  ? Math.min(
                      100,
                      Math.round((monthUsedTotal / q.monthlyLimit) * 100)
                    )
                  : 100;

              return (
                <div
                  key={q.feature}
                  className={cn(
                    "rounded-2xl border p-4 space-y-3 bg-white/[0.03]",
                    q.limitReached
                      ? "border-amber-400/50"
                      : "border-[var(--glass-border)]"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {q.label}
                    </span>
                    {q.limitReached ? (
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        Limit Reached
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-cyan-300">
                        {q.dailyRemaining} left today
                      </span>
                    )}
                  </div>

                  {/* Daily Meter */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                      <span>Daily</span>
                      <span>
                        {dayUsedTotal} / {q.dailyLimit}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          q.dailyRemaining === 0
                            ? "bg-amber-400"
                            : "bg-gradient-to-r from-violet-500 to-cyan-400"
                        )}
                        style={{ width: `${dayPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Monthly Meter */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                      <span>Monthly</span>
                      <span>
                        {monthUsedTotal} / {q.monthlyLimit} ({q.monthlyRemaining} left)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          q.monthlyRemaining === 0
                            ? "bg-rose-400"
                            : "bg-gradient-to-r from-indigo-500 to-violet-400"
                        )}
                        style={{ width: `${monthPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Recent Conversations & Recent Files */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="glass-panel rounded-3xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold tracking-wider">
                <MessageSquare className="h-4 w-4 text-cyan-400" />
                <span>Recent Conversations</span>
              </h2>
              <Link
                href="/chat"
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                Open Chat
              </Link>
            </div>

            {summary.recentConversations.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                No cloud conversations yet. Start a session in Chat!
              </p>
            ) : (
              <div className="space-y-2">
                {summary.recentConversations.map((c) => (
                  <Link
                    key={c.id}
                    href={`/chat?conversationId=${encodeURIComponent(c.id)}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--glass-border)] bg-white/[0.03] px-3.5 py-2.5 text-xs transition hover:border-cyan-400/50"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {c.title}
                    </span>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                      {formatRelativeTime(c.updatedAt)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-3xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="flex items-center gap-2 font-display text-base font-semibold tracking-wider">
                <FileText className="h-4 w-4 text-violet-400" />
                <span>Recent Files</span>
              </h2>
              <span className="text-[11px] text-[var(--text-muted)]">
                Private storage
              </span>
            </div>

            {fileError && (
              <p className="mb-3 text-xs text-rose-400" role="alert">
                {fileError}
              </p>
            )}

            {summary.recentFiles.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                No generated or uploaded files yet.
              </p>
            ) : (
              <div className="space-y-2">
                {summary.recentFiles.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--glass-border)] bg-white/[0.03] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-[var(--text-primary)]">
                        {f.fileName}
                      </p>
                      <p className="text-[10px] uppercase text-[var(--text-muted)]">
                        {f.fileType} · {formatBytes(f.fileSize)} ·{" "}
                        {formatRelativeTime(f.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleDownloadFile(f.id)}
                        aria-label={`Download ${f.fileName}`}
                        title="Download (signed URL)"
                        className="rounded-lg border border-[var(--glass-border)] p-1.5 text-cyan-300 hover:bg-cyan-500/15 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteFile(f.id)}
                        aria-label={`Delete ${f.fileName}`}
                        title="Delete file"
                        className="rounded-lg border border-[var(--glass-border)] p-1.5 text-[var(--text-muted)] hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
