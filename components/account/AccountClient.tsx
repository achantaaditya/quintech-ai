"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import { CosmicFallback2D } from "@/3d/CosmicFallback2D";
import { QUINTECH_MODELS } from "@/lib/models";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { QuintechModelId } from "@/lib/types";

interface AccountClientProps {
  user: {
    id: string;
    email: string;
    emailConfirmedAt: string | null;
    providers: string[];
    lastSignInAt: string | null;
    fullName: string;
    preferredModel: QuintechModelId;
  };
}

export function AccountClient({ user }: AccountClientProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(user.fullName);
  const [preferredModel, setPreferredModel] = useState<QuintechModelId>(
    user.preferredModel
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileErr(null);

    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, preferredModel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save profile.");
      setProfileMsg("Profile preferences saved.");
      router.refresh();
    } catch (err) {
      setProfileErr(
        err instanceof Error ? err.message : "Unable to update profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdErr(null);

    if (newPassword !== confirmPassword) {
      setPwdErr("Passwords do not match.");
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setSavingPwd(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      setPwdMsg("Password updated successfully.");
    } catch (err) {
      setPwdErr(
        err instanceof Error ? err.message : "Could not update password."
      );
    } finally {
      setSavingPwd(false);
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

  return (
    <div className="relative min-h-screen px-4 py-6 sm:px-8">
      <CosmicFallback2D
        view="hero"
        aiStatus="idle"
        theme="cosmic"
        showInChat={false}
      />

      <div className="relative z-10 mx-auto max-w-3xl space-y-6">
        <header className="flex items-center justify-between">
          <Link
            href="/chat"
            className="glass-panel inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-[var(--text-primary)] hover:border-cyan-400/50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Chat</span>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            className="glass-panel inline-flex h-9 items-center gap-2 rounded-xl border-rose-500/30 px-3.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </header>

        <section className="glass-panel-elevated rounded-3xl p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-400/40 bg-gradient-to-br from-violet-600/35 to-cyan-500/30">
                <UserIcon className="h-6 w-6 text-cyan-300" />
              </div>
              <div>
                <h1 className="font-display text-xl font-semibold tracking-wider">
                  Account &amp; Security
                </h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  Manage your Quintech identity, default Nemotron tier, and session
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {user.emailConfirmedAt ? "Email Verified" : "Active Session"}
              </span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl border border-[var(--glass-border)] bg-white/[0.03] p-3.5">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Account Email
              </p>
              <p className="mt-1 flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                <Mail className="h-3.5 w-3.5 text-cyan-400" />
                {user.email}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--glass-border)] bg-white/[0.03] p-3.5">
              <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Auth Providers
              </p>
              <p className="mt-1 flex items-center gap-1.5 font-medium capitalize text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                {user.providers.join(", ")}
              </p>
            </div>
          </div>

          {/* Profile Preferences Form */}
          <form onSubmit={handleSaveProfile} className="mt-6 space-y-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Profile Preferences
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="acct-name"
                  className="text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  Display Name
                </label>
                <input
                  id="acct-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={100}
                  className="mt-1 w-full rounded-xl border border-[var(--glass-border)] bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label
                  htmlFor="acct-model"
                  className="text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  Default Model Persona
                </label>
                <select
                  id="acct-model"
                  value={preferredModel}
                  onChange={(e) =>
                    setPreferredModel(e.target.value as QuintechModelId)
                  }
                  className="mt-1 w-full rounded-xl border border-[var(--glass-border)] bg-[#0b0f24] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                >
                  {QUINTECH_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — {m.tagline}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {profileMsg && (
              <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {profileMsg}
              </p>
            )}
            {profileErr && (
              <p className="text-xs text-rose-400" role="alert">
                {profileErr}
              </p>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-5 py-2 text-xs font-semibold text-white shadow hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {savingProfile ? "Saving…" : "Save Preferences"}
            </button>
          </form>

          {/* Change Password Form */}
          <form
            onSubmit={handleChangePassword}
            className="mt-8 border-t border-[var(--glass-border)] pt-6 space-y-4"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <KeyRound className="h-4 w-4 text-amber-300" />
              <span>Update Password</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="acct-new-pwd"
                  className="text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  New Password (min 8 chars)
                </label>
                <input
                  id="acct-new-pwd"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-xl border border-[var(--glass-border)] bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label
                  htmlFor="acct-confirm-pwd"
                  className="text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  Confirm New Password
                </label>
                <input
                  id="acct-confirm-pwd"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-xl border border-[var(--glass-border)] bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            {pwdMsg && (
              <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {pwdMsg}
              </p>
            )}
            {pwdErr && (
              <p className="text-xs text-rose-400" role="alert">
                {pwdErr}
              </p>
            )}

            <button
              type="submit"
              disabled={savingPwd}
              className="glass-panel rounded-xl border-violet-400/40 px-5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-cyan-400/60 disabled:opacity-50 cursor-pointer"
            >
              {savingPwd ? "Updating…" : "Update Password"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
