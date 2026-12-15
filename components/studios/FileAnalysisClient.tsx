"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSearch,
  FileText,
  Layers,
  ShieldAlert,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { CosmicFallback2D } from "@/3d/CosmicFallback2D";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";
import { useQuotaSummary } from "@/hooks/useQuotaSummary";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn, formatBytes, formatRelativeTime } from "@/lib/utils";

interface UploadedFileItem {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  createdAt?: string;
  signedUrl?: string | null;
}

interface ExtractedTable {
  title: string;
  headers: string[];
  rows: string[][];
}

const CONSENT_STORAGE_KEY = "quintech_nvidia_analysis_consent_v1";

export function FileAnalysisClient() {
  const { summary, refreshQuota } = useQuotaSummary();
  const uploadQuota = summary?.quotas.find((q) => q.feature === "upload") ?? null;

  const [files, setFiles] = useState<UploadedFileItem[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [tables, setTables] = useState<ExtractedTable[]>([]);
  const [excerpt, setExcerpt] = useState<string | null>(null);

  const [mode, setMode] = useState<"summarize" | "qa" | "tables" | "report">(
    "summarize"
  );
  const [question, setQuestion] = useState("");
  const [consentAccepted, setConsentAccepted] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(CONSENT_STORAGE_KEY) === "true";
  });

  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysisText, setAnalysisText] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadUploads() {
      try {
        const res = await fetch("/api/files/upload", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.files)) {
          setFiles(data.files);
          if (data.files[0]?.id) {
            setSelectedFileId(data.files[0].id);
          }
        }
      } catch {
        // ignore
      }
    }
    void loadUploads();
    return () => {
      cancelled = true;
    };
  }, []);

  const resolveUploadMime = (file: File): string => {
    const ext = file.name.toLowerCase().split(".").pop() || "";
    if (ext === "pdf") return "application/pdf";
    if (ext === "docx")
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (ext === "xlsx")
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    if (ext === "pptx")
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    if (ext === "csv") return "text/csv";
    if (ext === "md") return "text/markdown";
    return file.type || "text/plain";
  };

  const handleUpload = async (file: File) => {
    setErrorMsg(null);
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setErrorMsg("File must be non-empty and at most 10 MB.");
      return;
    }

    setUploading(true);
    try {
      const supabase = getSupabaseBrowserClient();
      let data: {
        file: UploadedFileItem;
        extraction?: { tables?: ExtractedTable[]; excerpt?: string };
        error?: string;
      };

      if (supabase) {
        // Direct-to-Supabase-Storage signed upload (bypasses Vercel's 4.5 MB payload cap)
        const prepRes = await fetch("/api/files/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "prepare",
            fileName: file.name,
            fileSize: file.size,
          }),
        });
        const prep = await prepRes.json();
        if (!prepRes.ok || !prep.storagePath || !prep.token || !prep.reservationId) {
          throw new Error(prep.error || "Failed to initialize secure file upload.");
        }

        const { error: putErr } = await supabase.storage
          .from("uploaded-documents")
          .uploadToSignedUrl(prep.storagePath, prep.token, file, {
            contentType: resolveUploadMime(file),
          });

        if (putErr) {
          await fetch("/api/files/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "abort",
              storagePath: prep.storagePath,
              reservationId: prep.reservationId,
            }),
          }).catch(() => {});
          throw new Error(putErr.message || "Direct storage upload failed.");
        }

        const completeRes = await fetch("/api/files/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "complete",
            storagePath: prep.storagePath,
            fileName: prep.safeFileName || file.name,
            reservationId: prep.reservationId,
          }),
        });
        data = await completeRes.json();
        if (!completeRes.ok) {
          throw new Error(data.error || "Uploaded file validation failed.");
        }
      } else {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/files/upload", {
          method: "POST",
          body: form,
        });
        data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "File upload failed.");
        }
      }

      const newItem: UploadedFileItem = data.file;
      setFiles((prev) => [newItem, ...prev]);
      setSelectedFileId(newItem.id);
      setTables(data.extraction?.tables ?? []);
      setExcerpt(data.extraction?.excerpt ?? null);
      setAnalysisText(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      void refreshQuota();
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/files/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setFiles((prev) => prev.filter((f) => f.id !== id));
      if (selectedFileId === id) {
        setSelectedFileId(null);
        setAnalysisText(null);
        setTables([]);
        setExcerpt(null);
      }
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFileId || !consentAccepted || analyzing) return;

    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/files/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileId: selectedFileId,
          mode,
          question: mode === "qa" ? question.trim() : undefined,
          consentAccepted: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Analysis failed.");
      }
      setAnalysisText(data.analysis);
      if (Array.isArray(data.tables)) setTables(data.tables);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setAnalyzing(false);
      void refreshQuota();
    }
  };

  const handleConsentChange = (checked: boolean) => {
    setConsentAccepted(checked);
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, checked ? "true" : "false");
    } catch {
      // ignore
    }
  };

  return (
    <div className="relative min-h-screen px-4 py-6 sm:px-8">
      <CosmicFallback2D
        view="hero"
        aiStatus={analyzing ? "thinking" : "idle"}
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

          {uploadQuota && (
            <div
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium",
                uploadQuota.limitReached
                  ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                  : "border-cyan-400/35 bg-cyan-500/10 text-cyan-200"
              )}
            >
              {uploadQuota.limitReached
                ? "Upload Limit Reached"
                : `${uploadQuota.dailyRemaining}/${uploadQuota.dailyLimit} uploads left today`}
            </div>
          )}
        </header>

        {/* Upload Zone */}
        <section className="glass-panel-elevated rounded-3xl p-6 sm:p-8 space-y-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-wider cosmic-heading-gradient">
              File Upload &amp; Analysis
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
              Securely upload PDF, DOCX, TXT, CSV, XLSX, or PPTX documents (max 10 MB). Files are validated by content signature, stored privately, and never executed.
            </p>
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void handleUpload(f);
            }}
            className="rounded-2xl border border-dashed border-violet-400/40 bg-white/[0.03] p-6 text-center transition hover:border-cyan-400/60"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.csv,.xlsx,.pptx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUpload(f);
                e.target.value = "";
              }}
            />
            <UploadCloud className="mx-auto mb-2 h-8 w-8 text-cyan-400" />
            <p className="text-xs font-medium text-[var(--text-primary)]">
              Drop a document here or click to select
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Supported: PDF, DOCX, TXT, CSV, XLSX, PPTX (content-verified)
            </p>
            <button
              type="button"
              disabled={uploading || Boolean(uploadQuota?.limitReached)}
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-5 py-2 text-xs font-semibold text-white shadow hover:brightness-110 disabled:opacity-45 cursor-pointer"
            >
              {uploading ? "Validating & Uploading…" : "Select Document"}
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Uploaded Files Selector */}
          {files.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Your Private Documents
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {files.map((f) => {
                  const selected = f.id === selectedFileId;
                  return (
                    <div
                      key={f.id}
                      onClick={() => setSelectedFileId(f.id)}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition cursor-pointer",
                        selected
                          ? "border-cyan-400/70 bg-violet-500/20"
                          : "border-[var(--glass-border)] bg-white/[0.02] hover:bg-white/[0.05]"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-4 w-4 shrink-0 text-cyan-400" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[var(--text-primary)]">
                            {f.fileName}
                          </p>
                          <p className="text-[10px] uppercase text-[var(--text-muted)]">
                            {f.fileType} · {formatBytes(f.fileSize)}
                            {f.createdAt ? ` · ${formatRelativeTime(f.createdAt)}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {f.signedUrl && (
                          <a
                            href={f.signedUrl}
                            onClick={(e) => e.stopPropagation()}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Download ${f.fileName}`}
                            className="rounded-lg p-1 text-cyan-300 hover:bg-white/10"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDelete(f.id);
                          }}
                          aria-label={`Delete ${f.fileName}`}
                          className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-rose-500/20 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Analysis Controls + Explicit NVIDIA Consent Gate */}
        {selectedFileId && (
          <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-5">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold tracking-wider">
              <FileSearch className="h-4 w-4 text-violet-400" />
              <span>Analyze Selected Document</span>
            </h2>

            {/* Explicit Data-Processing Consent Notice */}
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 space-y-2.5 text-xs">
              <p className="font-semibold text-amber-200 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-300" />
                NVIDIA API Processing Notice &amp; Consent
              </p>
              <p className="text-amber-100/85 leading-relaxed">
                Before running analysis, note that extracted text and table data from your document will be transmitted securely from the server to NVIDIA&apos;s Nemotron API for inference. Uploaded files are stored privately and never executed.
              </p>
              <label className="flex items-center gap-2 font-medium text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => handleConsentChange(e.target.checked)}
                  className="h-4 w-4 accent-cyan-400"
                />
                <span>
                  I understand and consent to sending extracted text to NVIDIA&apos;s API.
                </span>
              </label>
            </div>

            <form onSubmit={handleAnalyze} className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: "summarize", label: "Summarize" },
                    { id: "qa", label: "Q&A" },
                    { id: "tables", label: "Extract Tables" },
                    { id: "report", label: "Generate Report" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={cn(
                      "rounded-xl border px-3.5 py-1.5 text-xs font-medium transition cursor-pointer",
                      mode === m.id
                        ? "border-cyan-400/70 bg-violet-500/25 text-white"
                        : "border-[var(--glass-border)] text-[var(--text-secondary)]"
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {mode === "qa" && (
                <div>
                  <label
                    htmlFor="qa-question"
                    className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Question About This Document
                  </label>
                  <input
                    id="qa-question"
                    type="text"
                    required
                    maxLength={1500}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="What are the key financial assumptions or risks?"
                    className="mt-1.5 w-full rounded-xl border border-[var(--glass-border)] bg-black/25 px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-cyan-400"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={!consentAccepted || analyzing}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 px-6 py-2.5 text-xs font-semibold text-white shadow transition hover:brightness-110 disabled:opacity-45 cursor-pointer"
              >
                <Sparkles className={cn("h-4 w-4", analyzing && "animate-spin")} />
                <span>{analyzing ? "Analyzing with Nemotron…" : "Run Analysis"}</span>
              </button>
            </form>
          </section>
        )}

        {/* Analysis Output */}
        {analysisText && (
          <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              <span>Analysis Complete</span>
            </div>
            <MarkdownRenderer content={analysisText} />
          </section>
        )}

        {/* Extracted Tables & Excerpt */}
        {(tables.length > 0 || excerpt) && (
          <section className="glass-panel rounded-3xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Server-Extracted Structure Preview
            </h3>
            {tables.map((t, idx) => (
              <div
                key={idx}
                className="overflow-x-auto rounded-xl border border-[var(--glass-border)]"
              >
                <p className="bg-violet-500/15 px-3 py-2 text-xs font-semibold">
                  {t.title}
                </p>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-t border-[var(--glass-border)]">
                      {t.headers.map((h, i) => (
                        <th key={i} className="px-3 py-2 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {t.rows.slice(0, 15).map((r, rIdx) => (
                      <tr
                        key={rIdx}
                        className="border-t border-[var(--glass-border)]/50"
                      >
                        {t.headers.map((_, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5">
                            {r[cIdx] ?? ""}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            {excerpt && (
              <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--glass-border)] bg-black/25 p-3 text-[11px] text-[var(--text-secondary)]">
                {excerpt}
              </pre>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
