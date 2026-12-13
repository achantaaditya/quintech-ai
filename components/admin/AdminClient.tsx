"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Database,
  HardDrive,
  RefreshCw,
  Search,
  Shield,
  Sliders,
  UserCheck,
  Users,
} from "lucide-react";
import { CosmicFallback2D } from "@/3d/CosmicFallback2D";
import { cn } from "@/lib/utils";

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  plan: "free" | "pro";
  status: "active" | "suspended";
  adminRole: string | null;
  createdAt: string;
  totalRequests: number;
  failedRequests: number;
  inputTokens: number;
  outputTokens: number;
  documentsCount: number;
  imagesCount: number;
}

interface AdminTotals {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  totalRequests: number;
  failedRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  documentsGenerated: number;
  imagesGenerated: number;
}

interface PlanLimitRow {
  id: string;
  plan_name: "free" | "pro";
  feature: "chat" | "image" | "pdf" | "docx" | "xlsx" | "pptx" | "upload";
  daily_limit: number;
  monthly_limit: number;
  enabled: boolean;
}

interface AuditLogRow {
  id: string;
  admin_id: string;
  action: string;
  target_user_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

interface HealthSnapshot {
  nvidia: {
    ok: boolean;
    configured: boolean;
    latencyMs: number | null;
    detail: string;
  };
  supabase: { ok: boolean; latencyMs: number | null; detail: string };
  storage: {
    ok: boolean;
    buckets: Array<{ name: string; isPrivate: boolean }>;
    detail: string;
  };
}

export function AdminClient({ adminRole }: { adminRole: string }) {
  const [tab, setTab] = useState<"users" | "limits" | "audit">("users");
  const [search, setSearch] = useState("");
  const [totals, setTotals] = useState<AdminTotals | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [limits, setLimits] = useState<PlanLimitRow[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = async (q = "") => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [usersRes, plansRes, healthRes, auditRes] = await Promise.all([
        fetch(`/api/admin/users?q=${encodeURIComponent(q)}`, {
          cache: "no-store",
        }),
        fetch("/api/admin/plans", { cache: "no-store" }),
        fetch("/api/admin/health", { cache: "no-store" }),
        fetch("/api/admin/audit", { cache: "no-store" }),
      ]);

      if (usersRes.ok) {
        const uData = await usersRes.json();
        setTotals(uData.totals);
        setUsers(uData.users ?? []);
      }
      if (plansRes.ok) {
        const pData = await plansRes.json();
        setLimits(pData.limits ?? []);
      }
      if (healthRes.ok) {
        setHealth(await healthRes.json());
      }
      if (auditRes.ok) {
        const aData = await auditRes.json();
        setLogs(aData.logs ?? []);
      }
    } catch {
      setErrorMsg("Failed to refresh admin console data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const [usersRes, plansRes, healthRes, auditRes] = await Promise.all([
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/plans", { cache: "no-store" }),
        fetch("/api/admin/health", { cache: "no-store" }),
        fetch("/api/admin/audit", { cache: "no-store" }),
      ]);
      if (cancelled) return;
      if (usersRes.ok) {
        const uData = await usersRes.json();
        setTotals(uData.totals);
        setUsers(uData.users ?? []);
      }
      if (plansRes.ok) {
        const pData = await plansRes.json();
        setLimits(pData.limits ?? []);
      }
      if (healthRes.ok) setHealth(await healthRes.json());
      if (auditRes.ok) {
        const aData = await auditRes.json();
        setLogs(aData.logs ?? []);
      }
      setLoading(false);
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const handlePatchUser = async (
    userId: string,
    patch: { plan?: "free" | "pro"; status?: "active" | "suspended" }
  ) => {
    setErrorMsg(null);
    setStatusMessage(null);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || "Failed to update user.");
      return;
    }
    setStatusMessage("User updated and recorded in audit log.");
    await loadAll(search);
  };

  const handleSaveLimit = async (row: PlanLimitRow) => {
    setErrorMsg(null);
    setStatusMessage(null);
    const res = await fetch("/api/admin/plans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        planName: row.plan_name,
        feature: row.feature,
        dailyLimit: Number(row.daily_limit),
        monthlyLimit: Number(row.monthly_limit),
        enabled: row.enabled,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || "Failed to update plan limits.");
      return;
    }
    setStatusMessage(
      `Updated ${row.plan_name.toUpperCase()} / ${row.feature} limits.`
    );
    await loadAll(search);
  };

  const selectedUser = users.find((u) => u.id === selectedUserId) ?? null;

  return (
    <div className="relative min-h-screen px-4 py-6 sm:px-8">
      <CosmicFallback2D
        view="hero"
        aiStatus="idle"
        theme="cosmic"
        showInChat={false}
      />

      <div className="relative z-10 mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Link
              href="/dashboard"
              className="glass-panel inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-[var(--text-primary)] hover:border-cyan-400/50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>User Dashboard</span>
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-200">
              <Shield className="h-3.5 w-3.5" />
              Admin Console ({adminRole})
            </span>
          </div>

          <button
            type="button"
            onClick={() => void loadAll(search)}
            disabled={loading}
            className="glass-panel inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-[var(--text-primary)] hover:border-cyan-400/50 cursor-pointer"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            <span>Refresh All</span>
          </button>
        </header>

        {/* System Health Strip */}
        {health && (
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-panel rounded-2xl p-4 flex items-start gap-3">
              <Activity
                className={cn(
                  "h-5 w-5 shrink-0 mt-0.5",
                  health.nvidia.ok ? "text-emerald-400" : "text-rose-400"
                )}
              />
              <div>
                <p className="text-xs font-semibold">NVIDIA Nemotron API</p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {health.nvidia.detail}
                  {health.nvidia.latencyMs !== null
                    ? ` · ${health.nvidia.latencyMs}ms`
                    : ""}
                </p>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 flex items-start gap-3">
              <Database
                className={cn(
                  "h-5 w-5 shrink-0 mt-0.5",
                  health.supabase.ok ? "text-emerald-400" : "text-rose-400"
                )}
              />
              <div>
                <p className="text-xs font-semibold">Supabase Postgres</p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {health.supabase.detail}
                  {health.supabase.latencyMs !== null
                    ? ` · ${health.supabase.latencyMs}ms`
                    : ""}
                </p>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-4 flex items-start gap-3">
              <HardDrive
                className={cn(
                  "h-5 w-5 shrink-0 mt-0.5",
                  health.storage.ok ? "text-emerald-400" : "text-rose-400"
                )}
              />
              <div>
                <p className="text-xs font-semibold">Private Storage Buckets</p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {health.storage.detail}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Global KPI Totals */}
        {totals && (
          <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: "Total Users", value: `${totals.totalUsers} (${totals.suspendedUsers} susp.)` },
              { label: "Total Requests", value: totals.totalRequests.toLocaleString() },
              {
                label: "Total Tokens",
                value: (
                  totals.totalInputTokens + totals.totalOutputTokens
                ).toLocaleString(),
              },
              {
                label: "Docs / Images",
                value: `${totals.documentsGenerated} / ${totals.imagesGenerated}`,
              },
              { label: "Failed / Refunded", value: totals.failedRequests.toLocaleString() },
            ].map((kpi) => (
              <div key={kpi.label} className="glass-panel rounded-2xl p-4">
                <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  {kpi.label}
                </p>
                <p className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                  {kpi.value}
                </p>
              </div>
            ))}
          </section>
        )}

        {(statusMessage || errorMsg) && (
          <div className="space-y-2">
            {statusMessage && (
              <p className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                {statusMessage}
              </p>
            )}
            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
              >
                {errorMsg}
              </p>
            )}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2">
          {[
            { id: "users" as const, label: "Users & Subscriptions", icon: Users },
            { id: "limits" as const, label: "Plan Limits", icon: Sliders },
            { id: "audit" as const, label: "Audit Log", icon: Shield },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer",
                  tab === t.id
                    ? "bg-violet-600/35 border border-violet-400/60 text-white"
                    : "glass-panel text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Users Management */}
        {tab === "users" && (
          <section className="glass-panel rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold tracking-wider">
                User Accounts &amp; Usage
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadAll(search);
                }}
                className="relative w-full sm:w-72"
              >
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search email, name, or UUID…"
                  className="w-full rounded-xl border border-[var(--glass-border)] bg-black/25 pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                />
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--glass-border)] text-[11px] uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2.5 pr-4">User</th>
                    <th className="py-2.5 pr-4">Plan</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Requests</th>
                    <th className="py-2.5 pr-4">Tokens</th>
                    <th className="py-2.5 pr-4">Docs / Img</th>
                    <th className="py-2.5 pr-4">Failures</th>
                    <th className="py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]/50">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedUserId((prev) =>
                              prev === u.id ? null : u.id
                            )
                          }
                          className="text-left hover:text-cyan-300 cursor-pointer"
                        >
                          <p className="font-medium text-[var(--text-primary)]">
                            {u.fullName || u.email || u.id}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {u.email}
                            {u.adminRole ? ` · [${u.adminRole}]` : ""}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          aria-label={`Plan for ${u.email}`}
                          value={u.plan}
                          onChange={(e) =>
                            void handlePatchUser(u.id, {
                              plan: e.target.value as "free" | "pro",
                            })
                          }
                          className="rounded-lg border border-[var(--glass-border)] bg-[#0b0f24] px-2 py-1 text-xs"
                        >
                          <option value="free">free</option>
                          <option value="pro">pro</option>
                        </select>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase",
                            u.status === "active"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          )}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 pr-4">{u.totalRequests}</td>
                      <td className="py-3 pr-4">
                        {(u.inputTokens + u.outputTokens).toLocaleString()}
                      </td>
                      <td className="py-3 pr-4">
                        {u.documentsCount} / {u.imagesCount}
                      </td>
                      <td className="py-3 pr-4">{u.failedRequests}</td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() =>
                            void handlePatchUser(u.id, {
                              status:
                                u.status === "active" ? "suspended" : "active",
                            })
                          }
                          className={cn(
                            "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                            u.status === "active"
                              ? "border-rose-500/40 text-rose-300 hover:bg-rose-500/15"
                              : "border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/15"
                          )}
                        >
                          {u.status === "active" ? (
                            <>
                              <Ban className="h-3 w-3" />
                              <span>Suspend</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3 w-3" />
                              <span>Reactivate</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedUser && (
              <div className="rounded-2xl border border-cyan-400/35 bg-white/[0.03] p-4 text-xs space-y-1">
                <p className="font-semibold text-cyan-300">
                  Selected User Details: {selectedUser.email}
                </p>
                <p className="text-[var(--text-secondary)]">
                  UUID: <code>{selectedUser.id}</code> · Input Tokens:{" "}
                  {selectedUser.inputTokens.toLocaleString()} · Output Tokens:{" "}
                  {selectedUser.outputTokens.toLocaleString()} · Joined:{" "}
                  {new Date(selectedUser.createdAt).toLocaleString()}
                </p>
              </div>
            )}
          </section>
        )}

        {/* Tab 2: Plan Limits Editor */}
        {tab === "limits" && (
          <section className="glass-panel rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold tracking-wider">
              Configurable Plan Limits
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--glass-border)] text-[11px] uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-4">Plan</th>
                    <th className="py-2 pr-4">Feature</th>
                    <th className="py-2 pr-4">Daily Limit</th>
                    <th className="py-2 pr-4">Monthly Limit</th>
                    <th className="py-2 pr-4">Enabled</th>
                    <th className="py-2">Save</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]/50">
                  {limits.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-4 font-semibold uppercase">
                        {row.plan_name}
                      </td>
                      <td className="py-2.5 pr-4 capitalize">{row.feature}</td>
                      <td className="py-2.5 pr-4">
                        <input
                          type="number"
                          min={0}
                          value={row.daily_limit}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setLimits((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, daily_limit: val } : r
                              )
                            );
                          }}
                          className="w-24 rounded-lg border border-[var(--glass-border)] bg-black/25 px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2.5 pr-4">
                        <input
                          type="number"
                          min={0}
                          value={row.monthly_limit}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setLimits((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? { ...r, monthly_limit: val }
                                  : r
                              )
                            );
                          }}
                          className="w-28 rounded-lg border border-[var(--glass-border)] bg-black/25 px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2.5 pr-4">
                        <input
                          type="checkbox"
                          checked={row.enabled}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setLimits((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, enabled: checked } : r
                              )
                            );
                          }}
                          className="h-4 w-4 accent-cyan-400"
                        />
                      </td>
                      <td className="py-2.5">
                        <button
                          type="button"
                          onClick={() => void handleSaveLimit(row)}
                          className="rounded-lg bg-violet-600/80 px-3 py-1 text-[11px] font-semibold text-white hover:bg-violet-500 cursor-pointer"
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Tab 3: Audit Log */}
        {tab === "audit" && (
          <section className="glass-panel rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold tracking-wider">
              Admin Audit Log
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--glass-border)] text-[11px] uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-4">Timestamp</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Admin ID</th>
                    <th className="py-2 pr-4">Target User</th>
                    <th className="py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]/50">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-[var(--text-muted)]">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold text-cyan-300">
                        {log.action}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px]">
                        {log.admin_id.slice(0, 8)}…
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px]">
                        {log.target_user_id
                          ? `${log.target_user_id.slice(0, 8)}…`
                          : "—"}
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                        {JSON.stringify(log.details)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
