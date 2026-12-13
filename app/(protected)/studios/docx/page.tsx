import { DocumentStudioClient } from "@/components/studios/DocumentStudioClient";
import { requirePageUser } from "@/lib/auth/session";
import { DOCX_DOC_TYPES } from "@/lib/documents/schemas";

export const dynamic = "force-dynamic";

export default async function DocxStudioPage() {
  await requirePageUser("/studios/docx");

  return (
    <DocumentStudioClient
      kind="docx"
      title="Document Studio (DOCX)"
      subtitle="Produce formatted Word documents with multi-level headings, tables, running headers/footers, and page numbers."
      endpoint="/api/studios/docx"
      docTypes={DOCX_DOC_TYPES.map((t) => ({ value: t, label: t }))}
      samplePrompt="Draft a formal enterprise SaaS proposal for deploying Quintech AI across a 200-seat engineering team, covering security controls, onboarding timeline, and pricing tiers table."
    />
  );
}
