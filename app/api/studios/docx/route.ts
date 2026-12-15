import { z } from "zod";
import { renderDocxBuffer } from "@/lib/documents/renderers/docx";
import {
  DOCX_DOC_TYPES,
  docxDocumentSchema,
  studioPromptSchema,
} from "@/lib/documents/schemas";
import { handleStudioGeneration } from "@/lib/documents/studioHandler";

export const runtime = "nodejs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";

const docxRequestSchema = studioPromptSchema.extend({
  documentType: z.enum(DOCX_DOC_TYPES).default("report"),
});

export async function POST(req: Request) {
  return handleStudioGeneration({
    req,
    feature: "docx",
    fileType: "docx",
    contentType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    requestSchema: docxRequestSchema,
    docSchema: docxDocumentSchema,
    buildPrompts: (input) => ({
      generationType: input.documentType,
      fileBaseName: input.title || `quintech-${input.documentType}`,
      systemPrompt:
        'You are the QUINTECH AI Word Document Architect. Return a single JSON object matching: { "title": string, "subtitle"?: string, "headerText": string, "footerText": string, "includePageNumbers": boolean, "sections": [{ "heading": string, "level": 1|2|3, "paragraphs": string[], "bullets"?: string[], "table"?: { "headers": string[], "rows": string[][] } }] }.',
      userPrompt: `Create a ${input.documentType} DOCX document${
        input.title ? ` titled "${input.title}"` : ""
      } for this request:\n${input.prompt}`,
    }),
    demoFallback: (input) => ({
      title: input.title || `Quintech ${input.documentType.toUpperCase()}`,
      subtitle: "Prepared with QUINTECH AI Document Studio",
      headerText: "QUINTECH AI · DOCUMENT STUDIO",
      footerText: "Quintech Technologies",
      includePageNumbers: true,
      sections: [
        {
          heading: "Introduction",
          level: 1 as const,
          paragraphs: [
            `Prepared for request: "${input.prompt.slice(0, 200)}"`,
          ],
          bullets: [
            "Formatted headings, headers, footers, and page numbers",
            "Clean OOXML table formatting",
          ],
          table: {
            headers: ["Section", "Owner", "Priority"],
            rows: [
              ["Overview", "Quintech Core", "High"],
              ["Action Plan", "Workspace User", "Medium"],
            ],
          },
        },
      ],
    }),
    render: renderDocxBuffer,
  });
}
