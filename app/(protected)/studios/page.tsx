import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Presentation,
  Sparkles,
} from "lucide-react";
import { CosmicFallback2D } from "@/3d/CosmicFallback2D";
import { requirePageUser } from "@/lib/auth/session";
import { getUserDashboardSummary } from "@/lib/quota/summary";

export const dynamic = "force-dynamic";

const STUDIOS = [
  {
    feature: "pdf" as const,
    href: "/studios/pdf",
    title: "PDF Studio",
    description:
      "Executive reports, resumes, proposals, invoices, and technical documentation rendered in memory with pdf-lib.",
    icon: FileText,
    accent: "from-violet-600/35 to-indigo-600/30",
  },
  {
    feature: "docx" as const,
    href: "/studios/docx",
    title: "Document Studio (DOCX)",
    description:
      "Structured Word documents with multi-level headings, tables, running headers/footers, and page numbering.",
    icon: FileText,
    accent: "from-indigo-600/35 to-cyan-500/30",
  },
  {
    feature: "xlsx" as const,
    href: "/studios/xlsx",
    title: "Spreadsheet Studio (XLSX)",
    description:
      "Multi-sheet Excel workbooks with formatted tables, allowlisted Excel formulas, and summary metric breakdowns.",
    icon: FileSpreadsheet,
    accent: "from-cyan-600/35 to-emerald-500/25",
  },
  {
    feature: "pptx" as const,
    href: "/studios/pptx",
    title: "Presentation Studio (PPTX)",
    description:
      "Widescreen 16:9 pitch, business, and education decks with KPI cards, two-column layouts, tables, and speaker notes.",
    icon: Presentation,
    accent: "from-amber-500/30 to-violet-600/30",
  },
  {
    feature: "image" as const,
    href: "/studios/image",
    title: "Image Studio (Optional)",
    description:
      "Text-to-image generation via configurable NVIDIA GenAI NIM / Stability providers with Nemotron prompt refinement.",
    icon: ImageIcon,
    accent: "from-fuchsia-600/30 to-cyan-500/30",
  },
  {
    feature: "upload" as const,
    href: "/studios/analyze",
    title: "File Upload & Analysis",
    description:
      "Upload PDF, DOCX, TXT, CSV, XLSX, or PPTX files with content-signature validation, text/table extraction, and Nemotron analysis.",
    icon: FileSearch,
    accent: "from-emerald-600/30 to-indigo-600/30",
  },
];

export default async function StudiosHubPage() {
  const user = await requirePageUser("/studios");
  const summary = await getUserDashboardSummary(user.id);

  return (
    <div className="relative min-h-screen px-4 py-6 sm:px-8">
      <CosmicFallback2D
        view="hero"
        aiStatus="idle"
        theme="cosmic"
        showInChat={false}
      />

      <div className="relative z-10 mx-auto max-w-5xl space-y-6">
        <header className="flex items-center justify-between">
          <Link
            href="/chat"
            className="glass-panel inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-[var(--text-primary)] hover:border-cyan-400/50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Chat</span>
          </Link>

          <Link
            href="/dashboard"
            className="glass-panel inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <span>Usage Dashboard</span>
          </Link>
        </header>

        <section className="glass-panel-elevated rounded-3xl p-6 sm:p-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/10 px-3.5 py-1 text-xs font-medium text-[var(--accent-violet)]">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>Structured Nemotron Generation</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-wider cosmic-heading-gradient">
            QUINTECH AI Studios
          </h1>
          <p className="mt-2 mx-auto max-w-xl text-xs sm:text-sm text-[var(--text-secondary)]">
            NVIDIA Nemotron outputs schema-validated JSON, and Quintech&apos;s in-memory TypeScript renderers assemble downloadable files in private storage.
          </p>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {STUDIOS.map((s) => {
            const Icon = s.icon;
            const quota = summary?.quotas.find((q) => q.feature === s.feature);
            return (
              <Link
                key={s.feature}
                href={s.href}
                className="glass-panel group rounded-3xl p-6 transition hover:border-cyan-400/60 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-gradient-to-br ${s.accent}`}
                    >
                      <Icon className="h-5 w-5 text-white" />
                    </div>
                    {quota && (
                      <span className="rounded-full border border-[var(--glass-border)] px-2.5 py-0.5 text-[11px] text-cyan-300">
                        {quota.dailyRemaining}/{quota.dailyLimit} left today
                      </span>
                    )}
                  </div>

                  <div>
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      {s.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {s.description}
                    </p>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 group-hover:translate-x-1 transition-transform">
                  <span>Open Studio</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            );
          })}
        </section>
      </div>
    </div>
  );
}
