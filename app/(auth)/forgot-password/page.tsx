"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Mail } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const supabaseConfigured = isSupabaseConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setErrorMsg("Supabase authentication is not configured.");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        }
      );
      if (error) throw error;
      setSent(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to send reset link."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Reset Password"
      subtitle="Enter your account email and we will send a recovery link"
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

      {sent ? (
        <div className="space-y-4 text-center">
          <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 text-xs leading-relaxed text-emerald-100">
            <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-300" />
            <p className="font-semibold">Recovery Link Dispatched</p>
            <p className="mt-1 text-emerald-200/85">
              If an account exists for <strong>{email}</strong>, check your inbox for the password reset link.
            </p>
          </div>
          <Link
            href="/login"
            className="block text-xs font-semibold text-cyan-400 hover:text-cyan-300"
          >
            Back to Sign In
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="forgot-email"
              className="text-[11px] font-medium text-[var(--text-secondary)]"
            >
              Account Email
            </label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                id="forgot-email"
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

          <button
            type="submit"
            disabled={loading || !supabaseConfigured}
            className="w-full rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 py-2.5 text-xs font-semibold text-white shadow hover:brightness-110 disabled:opacity-45 cursor-pointer"
          >
            {loading ? "Sending Link…" : "Send Recovery Email"}
          </button>

          <p className="text-center text-xs text-[var(--text-secondary)]">
            Remembered your password?{" "}
            <Link
              href="/login"
              className="font-semibold text-cyan-400 hover:text-cyan-300"
            >
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
