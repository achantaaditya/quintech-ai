import { DocumentStudioClient } from "@/components/studios/DocumentStudioClient";
import { requirePageUser } from "@/lib/auth/session";
import { PPTX_DOC_TYPES } from "@/lib/documents/schemas";

export const dynamic = "force-dynamic";

export default async function PptxStudioPage() {
  await requirePageUser("/studios/pptx");

  return (
    <DocumentStudioClient
      kind="pptx"
      title="Presentation Studio (PPTX)"
      subtitle="Generate cosmic widescreen pitch, business, and education decks with KPI cards, two-column slides, tables, and speaker notes."
      endpoint="/api/studios/pptx"
      docTypes={PPTX_DOC_TYPES.map((t) => ({ value: t, label: t }))}
      samplePrompt="Create a 6-slide Series A pitch deck for Quintech AI showcasing our 3D spatial interface, NVIDIA Nemotron intelligence core, security architecture, traction metrics, and roadmap."
    />
  );
}
