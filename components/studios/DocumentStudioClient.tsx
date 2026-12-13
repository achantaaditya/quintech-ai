"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Presentation,
  Sparkles,
} from "lucide-react";
import { CosmicFallback2D } from "@/3d/CosmicFallback2D";
import { useQuotaSummary } from "@/hooks/useQuotaSummary";
import { cn, formatBytes } from "@/lib/utils";

export type StudioKind = "pdf" | "docx" | "xlsx" | "pptx";

interface StudioOption {
  value: string;
  label: string;
}

interface DocumentStudioClientProps {
  kind: StudioKind;
  title: string;
  subtitle: string;
  endpoint: string;
  docTypes: StudioOption[];
  samplePrompt: string;
}

interface GeneratedResult {
  file: {
    id: string;
    fileName: string;
    fileType: string;
    fileSize: number;
    signedUrl: string;
  };
  preview: Record<string, unknown>;
}

const STUDIO_NAV: Array<{
  kind: StudioKind;
  href: string;
  label: string;
  icon: typeof FileText;
}> = [
  { kind: "pdf", href: "/studios/pdf", label: "PDF", icon: FileText },
  { kind: "docx", href: "/studios/docx", label: "DOCX", icon: FileText },
  {
    kind: "xlsx",
    href: "/studios/xlsx",
    label: "XLSX",
    icon: FileSpreadsheet,
  },
  {
    kind: "pptx",
    href: "/studios/pptx",
    label: "PPTX",
    icon: Presentation,
  },
];

export function DocumentStudioClient({
  kind,
  title,
  subtitle,
  endpoint,
  docTypes,
  samplePrompt,
}: DocumentStudioClientProps) {
  const { summary, refreshQuota } = useQuotaSummary();
  const featureQuota = summary?.quotas.find((q) => q.feature === kind) ?? null;

  const [documentType, setDocumentType] = useState(docTypes[0]?.value ?? "");
  const [docTitle, setDocTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedResult | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || loading) return;

    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentType,
          title: docTitle.trim() || undefined,
          prompt: prompt.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Document generation failed.");
      }
      setResult(data as GeneratedResult);
      setActiveSheetIdx(0);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to generate document."
      );
    } finally {
      setLoading(false);
      void refreshQuota();
    }
  };

  const renderPreview = () => {
    if (!result) return null;
    const preview = result.preview;

    if (kind === "xlsx" && Array.isArray(preview.sheets)) {
      const sheets = preview.sheets as Array<{
        name: string;
        columns: Array<{ header: string }>;
        rows: Array<Array<string | number>>;
        formulas?: Array<{ cell: string; formula: string; label?: string }>;
      }>;
      const sheet = sheets[activeSheetIdx] ?? sheets[0];
      if (!sheet) return null;

      return (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {sheets.map((s, idx) => (
              <button
                key={s.name}
                type="button"
                onClick={() => setActiveSheetIdx(idx)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer",
                  idx === activeSheetIdx
                    ? "bg-cyan-500/20 border border-cyan-400/50 text-cyan-200"
                    : "border border-[var(--glass-border)] text-[var(--text-secondary)]"
                )}
              >
                {s.name}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--glass-border)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-violet-500/15">
                <tr>
                  {sheet.columns.map((c, i) => (
                    <th key={i} className="px-3 py-2 font-semibold">
                      {c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.slice(0, 12).map((r, rIdx) => (
                  <tr
                    key={rIdx}
                    className="border-t border-[var(--glass-border)]/50"
                  >
                    {sheet.columns.map((_, cIdx) => (
                      <td key={cIdx} className="px-3 py-2">
                        {String(r[cIdx] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {sheet.formulas && sheet.formulas.length > 0 && (
            <div className="rounded-xl border border-[var(--glass-border)] bg-white/[0.03] p-3 text-xs">
              <p className="font-semibold text-cyan-300 mb-1.5">
                Embedded Formulas
              </p>
              <div className="flex flex-wrap gap-2">
                {sheet.formulas.map((f, idx) => (
                  <code
                    key={idx}
                    className="rounded-md bg-black/30 px-2 py-1 font-mono text-[11px]"
                  >
                    {f.cell}: {f.formula}
                  </code>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (kind === "pptx" && Array.isArray(preview.slides)) {
      const slides = preview.slides as Array<{
        title: string;
        layout: string;
        subtitle?: string;
        bullets?: string[];
        leftBullets?: string[];
        rightBullets?: string[];
        metrics?: Array<{ label: string; value: string; note?: string }>;
        speakerNotes?: string;
      }>;
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {slides.map((s, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-[var(--glass-border)] bg-[#070B1E]/90 p-4 space-y-2"
            >
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-cyan-300">
                <span>Slide {idx + 1}</span>
                <span>{s.layout}</span>
              </div>
              <h3 className="text-sm font-semibold text-white">{s.title}</h3>
              {s.subtitle && (
                <p className="text-xs text-slate-300">{s.subtitle}</p>
              )}
              {s.bullets && s.bullets.length > 0 && (
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-300">
                  {s.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              )}
              {s.metrics && s.metrics.length > 0 && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {s.metrics.map((m, mIdx) => (
                    <div
                      key={mIdx}
                      className="rounded-lg border border-violet-400/25 bg-white/[0.04] p-2"
                    >
                      <p className="text-[10px] text-slate-400">{m.label}</p>
                      <p className="text-sm font-bold text-cyan-300">
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {s.speakerNotes && (
                <p className="border-t border-white/10 pt-2 text-[11px] italic text-slate-400">
                  Notes: {s.speakerNotes}
                </p>
              )}
            </div>
          ))}
        </div>
      );
    }

    // PDF & DOCX structured preview
    const sections = (preview.sections ?? []) as Array<{
      heading: string;
      paragraphs?: string[];
      bullets?: string[];
    }>;
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-[var(--glass-border)] bg-white/[0.03] p-4">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {String(preview.title ?? result.file.fileName)}
          </h3>
          {typeof preview.summary === "string" && (
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {preview.summary}
            </p>
          )}
        </div>

        <div className="space-y-3">
          {sections.map((sec, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-[var(--glass-border)] bg-white/[0.02] p-3.5 space-y-2"
            >
              <h4 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                {sec.heading}
              </h4>
              {sec.paragraphs?.map((p, pIdx) => (
                <p
                  key={pIdx}
                  className="text-xs leading-relaxed text-[var(--text-secondary)]"
                >
                  {p}
                </p>
              ))}
              {sec.bullets && sec.bullets.length > 0 && (
                <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--text-secondary)]">
                  {sec.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    );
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
            <Link
              href="/dashboard"
              className="glass-panel inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span>Dashboard</span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5">
            {STUDIO_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.kind}
                  href={item.href}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition",
                    item.kind === kind
                      ? "bg-violet-600/35 border border-violet-400/60 text-white"
                      : "glass-panel text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </header>

        <section className="glass-panel-elevated rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-wider cosmic-heading-gradient">
                {title}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
                {subtitle}
              </p>
            </div>

            {featureQuota && (
              <div
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium",
                  featureQuota.limitReached
                    ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                    : "border-cyan-400/35 bg-cyan-500/10 text-cyan-200"
                )}
              >
                {featureQuota.limitReached
                  ? "Quota Limit Reached"
                  : `${featureQuota.dailyRemaining}/${featureQuota.dailyLimit} left today`}
              </div>
            )}
          </div>

          {featureQuota?.limitReached && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/10 p-3 text-xs text-amber-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                You have reached your {kind.toUpperCase()} quota for this period. Check your{" "}
                <Link href="/dashboard" className="underline text-cyan-300">
                  Dashboard
                </Link>{" "}
                for reset schedules.
              </span>
            </div>
          )}

          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Document Type
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {docTypes.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDocumentType(opt.value)}
                    className={cn(
                      "rounded-xl border px-3 py-1.5 text-xs font-medium capitalize transition cursor-pointer",
                      documentType === opt.value
                        ? "border-cyan-400/70 bg-violet-500/25 text-white"
                        : "border-[var(--glass-border)] text-[var(--text-secondary)] hover:bg-white/[0.05]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="studio-title"
                className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Document Title (Optional)
              </label>
              <input
                id="studio-title"
                type="text"
                maxLength={120}
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="e.g., Q4 Cosmic Infrastructure Strategy"
                className="mt-1.5 w-full rounded-xl border border-[var(--glass-border)] bg-black/25 px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="studio-prompt"
                  className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Generation Prompt
                </label>
                <button
                  type="button"
                  onClick={() => setPrompt(samplePrompt)}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  Use sample prompt
                </button>
              </div>
              <textarea
                id="studio-prompt"
                required
                rows={4}
                maxLength={4000}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe the content, sections, metrics, or tables you want Nemotron to structure…"
                className="mt-1.5 w-full rounded-2xl border border-[var(--glass-border)] bg-black/25 p-3.5 text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
              />
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-400" role="alert">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || !prompt.trim() || Boolean(featureQuota?.limitReached)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 px-6 py-2.5 text-xs font-semibold text-white shadow-[0_0_24px_-4px_rgba(139,92,246,0.75)] transition hover:brightness-110 disabled:opacity-45 cursor-pointer"
            >
              <Sparkles className={cn("h-4 w-4", loading && "animate-spin")} />
              <span>
                {loading
                  ? `Generating ${kind.toUpperCase()}…`
                  : `Generate ${kind.toUpperCase()}`}
              </span>
            </button>
          </form>
        </section>

        {result && (
          <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-4">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {result.file.fileName}
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {result.file.fileType.toUpperCase()} ·{" "}
                    {formatBytes(result.file.fileSize)} · Private signed link (60s)
                  </p>
                </div>
              </div>

              <a
                href={result.file.signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow hover:brightness-110"
              >
                <Download className="h-4 w-4" />
                <span>Download {result.file.fileType.toUpperCase()}</span>
              </a>
            </div>

            {renderPreview()}
          </section>
        )}
      </div>
    </div>
  );
}
