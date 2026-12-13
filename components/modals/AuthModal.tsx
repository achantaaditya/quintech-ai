"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Globe, Mail, ShieldCheck, Sparkles, X } from "lucide-react";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const supabaseEnabled = isSupabaseConfigured();

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setErrorMsg("Supabase environment variables are not configured yet.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        onClose();
        router.push("/chat");
        router.refresh();
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/chat`,
          },
        });
        if (error) throw error;
        setStatusMsg(
          "Account created! Check your email inbox to verify your address."
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setLoading(true);
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/chat`,
      },
    });
    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            className="glass-panel-elevated relative z-10 w-full max-w-md rounded-3xl p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-violet-400" />
                <h2
                  id="auth-modal-title"
                  className="font-display text-lg font-semibold tracking-wider"
                >
                  Quintech Identity
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close sign in dialog"
                className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!supabaseEnabled ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                  <p className="font-semibold text-amber-300 mb-1 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4" />
                    Authentication Not Configured
                  </p>
                  Supabase keys are not configured in <code>.env.local</code> yet. Add{" "}
                  <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                  <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to enable account login, chat, and Google sign-in.
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 py-2.5 text-xs font-semibold text-white shadow hover:brightness-110 cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleAuth}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--glass-border)] bg-white/[0.06] py-2.5 text-xs font-semibold transition hover:bg-white/10 cursor-pointer"
                >
                  <Globe className="h-4 w-4 text-cyan-400" />
                  <span>Continue with Google</span>
                </button>

                <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                  <span className="h-px flex-1 bg-[var(--glass-border)]" />
                  <span>OR EMAIL</span>
                  <span className="h-px flex-1 bg-[var(--glass-border)]" />
                </div>

                <form onSubmit={handleEmailAuth} className="space-y-3">
                  <div>
                    <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Email Address
                    </label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@quintech.ai"
                        className="w-full rounded-xl border border-[var(--glass-border)] bg-black/20 pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="mt-1 w-full rounded-xl border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  {errorMsg && (
                    <p className="text-xs text-rose-400" role="alert">
                      {errorMsg}
                    </p>
                  )}
                  {statusMsg && (
                    <p className="text-xs text-emerald-400">{statusMsg}</p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 py-2.5 text-xs font-semibold text-white shadow hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {loading
                      ? "Connecting…"
                      : mode === "signin"
                      ? "Sign In"
                      : "Create Account"}
                  </button>
                </form>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setMode((m) => (m === "signin" ? "signup" : "signin"))
                    }
                    className="hover:text-cyan-300 cursor-pointer"
                  >
                    {mode === "signin"
                      ? "Need an account? Sign up"
                      : "Already have an account? Sign in"}
                  </button>
                  <Link
                    href="/forgot-password"
                    onClick={onClose}
                    className="hover:text-cyan-300"
                  >
                    Forgot password?
                  </Link>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
