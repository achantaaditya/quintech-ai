"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Globe, Lock, Mail } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectedFrom = sanitizeRedirectPath(
    searchParams.get("redirectedFrom"),
    "/chat"
  );
  const reason = searchParams.get("reason");
  const urlError = searchParams.get("error");
  const resetSuccess = searchParams.get("reset") === "success";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(urlError);

  const supabaseConfigured = isSupabaseConfigured();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setErrorMsg("Supabase authentication is not configured.");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      router.replace(redirectedFrom);
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Invalid email or password."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setErrorMsg("Supabase authentication is not configured.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    const callbackUrl = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
      redirectedFrom
    )}`;

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl },
    });

    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Welcome Back"
      subtitle="Sign in to access your QUINTECH AI workspace"
    >
      {reason === "session_expired" && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
          <span>Your session has expired. Please sign in again to continue.</span>
        </div>
      )}

      {reason === "suspended" && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
          <span>Your account has been suspended by an administrator.</span>
        </div>
      )}

      {reason === "auth_unconfigured" && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
          <span>
            Supabase environment variables (<code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>) are not configured yet.
          </span>
        </div>
      )}

      {resetSuccess && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-300" />
          <span>Password updated successfully. Sign in with your new password.</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="space-y-4">
        <button
          type="button"
          disabled={loading || !supabaseConfigured}
          onClick={handleGoogleLogin}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--glass-border)] bg-white/[0.06] py-2.5 text-xs font-semibold transition hover:bg-white/10 disabled:opacity-45 cursor-pointer"
        >
          <Globe className="h-4 w-4 text-cyan-400" />
          <span>Continue with Google</span>
        </button>

        <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span className="h-px flex-1 bg-[var(--glass-border)]" />
          <span>OR SIGN IN WITH EMAIL</span>
          <span className="h-px flex-1 bg-[var(--glass-border)]" />
        </div>

        <form onSubmit={handleLogin} className="space-y-3.5">
          <div>
            <label
              htmlFor="login-email"
              className="text-[11px] font-medium text-[var(--text-secondary)]"
            >
              Email Address
            </label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@quintech.ai"
                className="w-full rounded-xl border border-[var(--glass-border)] bg-black/25 pl-9 pr-3 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="text-[11px] font-medium text-[var(--text-secondary)]"
              >
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-[11px] text-cyan-400 hover:text-cyan-300"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative mt-1">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[var(--glass-border)] bg-black/25 pl-9 pr-3 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !supabaseConfigured}
            className="w-full rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 py-2.5 text-xs font-semibold text-white shadow-[0_0_24px_-4px_rgba(139,92,246,0.7)] transition hover:brightness-110 disabled:opacity-45 cursor-pointer"
          >
            {loading ? "Authenticating…" : "Sign In"}
          </button>
        </form>

        <p className="text-center text-xs text-[var(--text-secondary)] pt-1">
          New to Quintech AI?{" "}
          <Link
            href={`/register?redirectedFrom=${encodeURIComponent(redirectedFrom)}`}
            className="font-semibold text-cyan-400 hover:text-cyan-300"
          >
            Create an account
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#040611]" />}>
      <LoginForm />
    </Suspense>
  );
}
