"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Lock,
  Mail,
  RefreshCw,
  User,
} from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectedFrom = sanitizeRedirectPath(
    searchParams.get("redirectedFrom"),
    "/chat"
  );

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  const supabaseConfigured = isSupabaseConfigured();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setErrorMsg("Supabase authentication is not configured.");
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
            redirectedFrom
          )}`,
        },
      });
      if (error) throw error;

      if (data.session) {
        router.replace(redirectedFrom);
        router.refresh();
      } else {
        setVerificationSent(true);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to create account."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !email.trim()) return;
    setResending(true);
    setErrorMsg(null);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          redirectedFrom
        )}`,
      },
    });
    if (error) setErrorMsg(error.message);
    setResending(false);
  };

  const handleGoogleLogin = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setLoading(true);
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          redirectedFrom
        )}`,
      },
    });
    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create Account"
      subtitle="Join QUINTECH AI to unlock Nemotron chat, studios, and cloud sync"
    >
      {errorMsg && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
          <span>{errorMsg}</span>
        </div>
      )}

      {verificationSent ? (
        <div className="space-y-4 text-center">
          <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 text-xs leading-relaxed text-emerald-100">
            <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-300" />
            <p className="font-semibold">Verification Email Sent</p>
            <p className="mt-1 text-emerald-200/85">
              We sent a confirmation link to <strong>{email}</strong>. Click the link in your inbox to activate your account.
            </p>
          </div>

          <button
            type="button"
            disabled={resending}
            onClick={handleResendVerification}
            className="glass-panel inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-cyan-400/50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
            <span>{resending ? "Resending…" : "Resend verification email"}</span>
          </button>

          <Link
            href="/login"
            className="block text-xs font-semibold text-cyan-400 hover:text-cyan-300"
          >
            Return to Sign In
          </Link>
        </div>
      ) : (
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
            <span>OR REGISTER WITH EMAIL</span>
            <span className="h-px flex-1 bg-[var(--glass-border)]" />
          </div>

          <form onSubmit={handleRegister} className="space-y-3">
            <div>
              <label
                htmlFor="reg-name"
                className="text-[11px] font-medium text-[var(--text-secondary)]"
              >
                Full Name
              </label>
              <div className="relative mt-1">
                <User className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ada Lovelace"
                  className="w-full rounded-xl border border-[var(--glass-border)] bg-black/25 pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-email"
                className="text-[11px] font-medium text-[var(--text-secondary)]"
              >
                Email Address
              </label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@quintech.ai"
                  className="w-full rounded-xl border border-[var(--glass-border)] bg-black/25 pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-password"
                className="text-[11px] font-medium text-[var(--text-secondary)]"
              >
                Password (min 8 characters)
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[var(--glass-border)] bg-black/25 pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-confirm"
                className="text-[11px] font-medium text-[var(--text-secondary)]"
              >
                Confirm Password
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  id="reg-confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[var(--glass-border)] bg-black/25 pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !supabaseConfigured}
              className="w-full rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 py-2.5 text-xs font-semibold text-white shadow-[0_0_24px_-4px_rgba(139,92,246,0.7)] transition hover:brightness-110 disabled:opacity-45 cursor-pointer"
            >
              {loading ? "Creating Account…" : "Create Account"}
            </button>
          </form>

          <p className="text-center text-xs text-[var(--text-secondary)] pt-1">
            Already have an account?{" "}
            <Link
              href={`/login?redirectedFrom=${encodeURIComponent(redirectedFrom)}`}
              className="font-semibold text-cyan-400 hover:text-cyan-300"
            >
              Sign in
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#040611]" />}>
      <RegisterForm />
    </Suspense>
  );
}
