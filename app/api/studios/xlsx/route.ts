import { z } from "zod";
import { renderXlsxBuffer } from "@/lib/documents/renderers/xlsx";
import {
  studioPromptSchema,
  XLSX_DOC_TYPES,
  xlsxDocumentSchema,
} from "@/lib/documents/schemas";
import { handleStudioGeneration } from "@/lib/documents/studioHandler";

export const runtime = "nodejs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";

const xlsxRequestSchema = studioPromptSchema.extend({
  documentType: z.enum(XLSX_DOC_TYPES).default("budget"),
});

export async function POST(req: Request) {
  return handleStudioGeneration({
    req,
    feature: "xlsx",
    fileType: "xlsx",
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    requestSchema: xlsxRequestSchema,
    docSchema: xlsxDocumentSchema,
    buildPrompts: (input) => ({
      generationType: input.documentType,
      fileBaseName: input.title || `quintech-${input.documentType}`,
      systemPrompt:
        'You are the QUINTECH AI Spreadsheet Architect. Return ONE JSON object matching: { "workbookTitle": string, "sheets": [{ "name": string (max 31 chars), "columns": [{ "header": string, "width"?: number }], "rows": (string|number)[][], "formulas"?: [{ "cell": "B7", "formula": "=SUM(B2:B6)", "label"?: "Total" }], "summaryMetric"?: { "title": string, "categoryColumnIndex": number, "valueColumnIndex": number } }] }. Allowed formula functions: SUM, AVERAGE, MIN, MAX, COUNT, ROUND, IF only.',
      userPrompt: `Create a ${input.documentType} Excel workbook${
        input.title ? ` titled "${input.title}"` : ""
      } for this request:\n${input.prompt}`,
    }),
    demoFallback: (input) => ({
      workbookTitle: input.title || `Quintech ${input.documentType.toUpperCase()}`,
      sheets: [
        {
          name: "Overview",
          columns: [
            { header: "Category", width: 24 },
            { header: "Q1 Estimate", width: 16 },
            { header: "Q2 Estimate", width: 16 },
          ],
          rows: [
            ["Compute & Inference", 1200, 1450],
            ["Storage & Auth", 300, 350],
            ["Engineering Ops", 2500, 2600],
          ],
          formulas: [
            { cell: "B6", formula: "=SUM(B2:B4)", label: "Total" },
            { cell: "C6", formula: "=SUM(C2:C4)" },
          ],
          summaryMetric: {
            title: "Q2 Allocation Breakdown",
            categoryColumnIndex: 0,
            valueColumnIndex: 2,
          },
        },
      ],
    }),
    render: renderXlsxBuffer,
  });
}
