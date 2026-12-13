import { DocumentStudioClient } from "@/components/studios/DocumentStudioClient";
import { requirePageUser } from "@/lib/auth/session";
import { XLSX_DOC_TYPES } from "@/lib/documents/schemas";

export const dynamic = "force-dynamic";

export default async function XlsxStudioPage() {
  await requirePageUser("/studios/xlsx");

  return (
    <DocumentStudioClient
      kind="xlsx"
      title="Spreadsheet Studio (XLSX)"
      subtitle="Build multi-sheet Excel workbooks with formatted tables, allowlisted formulas, and summary metric sheets."
      endpoint="/api/studios/xlsx"
      docTypes={XLSX_DOC_TYPES.map((t) => ({ value: t, label: t }))}
      samplePrompt="Build a 2027 SaaS operating budget workbook with monthly/quarterly categories (Inference, Storage, Engineering, Marketing), Q1-Q4 estimates, SUM/AVERAGE formulas, and a Q4 allocation summary."
    />
  );
}
