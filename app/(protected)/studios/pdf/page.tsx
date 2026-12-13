import { DocumentStudioClient } from "@/components/studios/DocumentStudioClient";
import { requirePageUser } from "@/lib/auth/session";
import { PDF_DOC_TYPES } from "@/lib/documents/schemas";

export const dynamic = "force-dynamic";

export default async function PdfStudioPage() {
  await requirePageUser("/studios/pdf");

  return (
    <DocumentStudioClient
      kind="pdf"
      title="PDF Studio"
      subtitle="Generate structured reports, resumes, proposals, invoices, and documentation rendered in memory with pdf-lib."
      endpoint="/api/studios/pdf"
      docTypes={PDF_DOC_TYPES.map((t) => ({ value: t, label: t }))}
      samplePrompt="Create an executive technical report evaluating zero-trust AI infrastructure for Quintech Technologies, including key architectural pillars, SLA metrics table, and rollout milestones."
    />
  );
}
