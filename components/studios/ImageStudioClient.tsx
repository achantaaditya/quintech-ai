"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Image as ImageIcon,
  Layers,
  Sparkles,
} from "lucide-react";
import { CosmicFallback2D } from "@/3d/CosmicFallback2D";
import { useQuotaSummary } from "@/hooks/useQuotaSummary";
import { cn, formatBytes, formatRelativeTime } from "@/lib/utils";

interface ImageHistoryItem {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  createdAt: string;
  signedUrl: string | null;
}

export function ImageStudioClient() {
  const { summary, refreshQuota } = useQuotaSummary();
  const imageQuota = summary?.quotas.find((q) => q.feature === "image") ?? null;

  const [configured, setConfigured] = useState<boolean | null>(null);
  const [providerInfo, setProviderInfo] = useState<{
    provider: string | null;
    model: string | null;
  }>({ provider: null, model: null });
  const [history, setHistory] = useState<ImageHistoryItem[]>([]);

  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<"1:1" | "16:9" | "9:16">("1:1");
  const [refineWithNemotron, setRefineWithNemotron] = useState(true);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState<{
    signedUrl: string;
    fileName: string;
    refinedPrompt?: string;
  } | null>(null);

  const loadState = async () => {
    try {
      const res = await fetch("/api/studios/image", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setConfigured(Boolean(data.configured));
      setProviderInfo({ provider: data.provider, model: data.model });
      setHistory(Array.isArray(data.history) ? data.history : []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      try {
        const res = await fetch("/api/studios/image", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        setConfigured(Boolean(data.configured));
        setProviderInfo({ provider: data.provider, model: data.model });
        setHistory(Array.isArray(data.history) ? data.history : []);
      } catch {
        // ignore
      }
    }
    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loading) return;

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/studios/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          negativePrompt: negativePrompt.trim() || undefined,
          aspectRatio,
          refineWithNemotron,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Image generation failed.");
      }

      setActiveImage({
        signedUrl: data.file.signedUrl,
        fileName: data.file.fileName,
        refinedPrompt: data.refinedPrompt,
      });
      await loadState();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to generate image."
      );
    } finally {
      setLoading(false);
      void refreshQuota();
    }
  };

  return (
    <div className="relative min-h-screen px-4 py-6 sm:px-8">
      <CosmicFallback2D
        view="hero"
        aiStatus={loading ? "thinking" : "idle"}
        theme="cosmic"
        showInChat={false}
      />

      <div className="relative z-10 mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link
              href="/studios"
              className="glass-panel inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[var(--text-primary)] hover:border-cyan-400/50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>All Studios</span>
            </Link>
            <Link
              href="/chat"
              className="glass-panel inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Chat</span>
            </Link>
          </div>

          {imageQuota && (
            <div
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium",
                imageQuota.limitReached
                  ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                  : "border-cyan-400/35 bg-cyan-500/10 text-cyan-200"
              )}
            >
              {imageQuota.limitReached
                ? "Image Limit Reached"
                : `${imageQuota.dailyRemaining}/${imageQuota.dailyLimit} left today`}
            </div>
          )}
        </header>

        <section className="glass-panel-elevated rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-wider cosmic-heading-gradient">
                Image Studio
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
                Optional text-to-image studio with Nemotron prompt refinement and private storage.
              </p>
            </div>

            {providerInfo.model && (
              <span className="glass-panel rounded-xl px-3 py-1.5 text-[11px] text-cyan-300">
                {providerInfo.provider}: {providerInfo.model}
              </span>
            )}
          </div>

          {configured === false && (
            <div
              role="status"
              className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100"
            >
              <p className="font-semibold text-amber-200 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-300" />
                Optional Image Provider Not Configured
              </p>
              <p className="mt-1 text-amber-100/80">
                To enable Image Studio, configure <code>IMAGE_PROVIDER</code> (e.g.{" "}
                <code>nvidia</code> or <code>stability</code>) and{" "}
                <code>IMAGE_API_KEY</code> on the server.
              </p>
            </div>
          )}

          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label
                htmlFor="img-prompt"
                className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Visual Prompt
              </label>
              <textarea
                id="img-prompt"
                required
                rows={3}
                maxLength={1500}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe a cosmic scene, architectural concept, or product render…"
                className="mt-1.5 w-full rounded-2xl border border-[var(--glass-border)] bg-black/25 p-3.5 text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="img-neg"
                  className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Negative Prompt (Optional)
                </label>
                <input
                  id="img-neg"
                  type="text"
                  maxLength={400}
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  placeholder="blurry, distorted text, low resolution"
                  className="mt-1.5 w-full rounded-xl border border-[var(--glass-border)] bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Aspect Ratio
                </span>
                <div className="mt-1.5 flex gap-2">
                  {(["1:1", "16:9", "9:16"] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={cn(
                        "flex-1 rounded-xl border py-2 text-xs font-medium transition cursor-pointer",
                        aspectRatio === ratio
                          ? "border-cyan-400/70 bg-violet-500/25 text-white"
                          : "border-[var(--glass-border)] text-[var(--text-secondary)]"
                      )}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={refineWithNemotron}
                onChange={(e) => setRefineWithNemotron(e.target.checked)}
                className="h-4 w-4 accent-violet-500"
              />
              <span>Refine visual prompt with NVIDIA Nemotron before rendering</span>
            </label>

            {errorMsg && (
              <p className="text-xs text-rose-400" role="alert">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={
                loading ||
                !prompt.trim() ||
                configured === false ||
                Boolean(imageQuota?.limitReached)
              }
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 px-6 py-2.5 text-xs font-semibold text-white shadow transition hover:brightness-110 disabled:opacity-45 cursor-pointer"
            >
              <Sparkles className={cn("h-4 w-4", loading && "animate-spin")} />
              <span>{loading ? "Rendering Image…" : "Generate Image"}</span>
            </button>
          </form>
        </section>

        {activeImage && (
          <section className="glass-panel rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Latest Generation
              </h2>
              <a
                href={activeImage.signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </a>
            </div>
            {activeImage.refinedPrompt && (
              <p className="text-xs italic text-[var(--text-secondary)]">
                Refined prompt: {activeImage.refinedPrompt}
              </p>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeImage.signedUrl}
              alt={activeImage.fileName}
              className="mx-auto max-h-[520px] rounded-2xl border border-[var(--glass-border)] object-contain"
            />
          </section>
        )}

        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold tracking-wider">
            <ImageIcon className="h-4 w-4 text-cyan-400" />
            <span>Image History</span>
          </h2>
          {history.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No generated images yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--glass-border)] bg-white/[0.03] overflow-hidden"
                >
                  {item.signedUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.signedUrl}
                      alt={item.fileName}
                      className="h-44 w-full object-cover"
                    />
                  )}
                  <div className="p-3 flex items-center justify-between text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.fileName}</p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        {formatBytes(item.fileSize)} ·{" "}
                        {formatRelativeTime(item.createdAt)}
                      </p>
                    </div>
                    {item.signedUrl && (
                      <a
                        href={item.signedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Download ${item.fileName}`}
                        className="rounded-lg border border-[var(--glass-border)] p-1.5 text-cyan-300 hover:bg-cyan-500/15"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
