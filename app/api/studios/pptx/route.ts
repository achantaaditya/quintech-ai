import { z } from "zod";
import { renderPptxBuffer } from "@/lib/documents/renderers/pptx";
import {
  PPTX_DOC_TYPES,
  pptxDocumentSchema,
  studioPromptSchema,
} from "@/lib/documents/schemas";
import { handleStudioGeneration } from "@/lib/documents/studioHandler";

export const runtime = "nodejs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";

const pptxRequestSchema = studioPromptSchema.extend({
  documentType: z.enum(PPTX_DOC_TYPES).default("pitch"),
});

export async function POST(req: Request) {
  return handleStudioGeneration({
    req,
    feature: "pptx",
    fileType: "pptx",
    contentType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    requestSchema: pptxRequestSchema,
    docSchema: pptxDocumentSchema,
    buildPrompts: (input) => ({
      generationType: input.documentType,
      fileBaseName: input.title || `quintech-${input.documentType}-deck`,
      systemPrompt:
        'You are the QUINTECH AI Presentation Architect. Return ONE JSON object matching: { "deckTitle": string, "subtitle"?: string, "deckType": "' +
        input.documentType +
        '", "themeAccent": "violet"|"cyan"|"gold", "slides": [{ "title": string, "layout": "title"|"bullets"|"two_column"|"metrics"|"table", "subtitle"?: string, "bullets"?: string[], "leftBullets"?: string[], "rightBullets"?: string[], "metrics"?: [{ "label": string, "value": string, "note"?: string }], "table"?: { "headers": string[], "rows": string[][] }, "speakerNotes"?: string }] }. Generate between 4 and 12 slides.',
      userPrompt: `Create a ${input.documentType} presentation deck${
        input.title ? ` titled "${input.title}"` : ""
      } for this request:\n${input.prompt}`,
    }),
    demoFallback: (input) => ({
      deckTitle: input.title || `Quintech ${input.documentType.toUpperCase()} Deck`,
      subtitle: "Crafted in QUINTECH AI Presentation Studio",
      deckType: input.documentType,
      themeAccent: "violet" as const,
      slides: [
        {
          title: input.title || "QUINTECH AI Presentation",
          layout: "title" as const,
          subtitle: input.prompt.slice(0, 120),
          speakerNotes: "Opening title slide.",
        },
        {
          title: "Strategic Pillars",
          layout: "two_column" as const,
          leftBullets: [
            "NVIDIA Nemotron structured reasoning",
            "Schema-validated JSON generation",
          ],
          rightBullets: [
            "In-memory OOXML slide rendering",
            "Private signed-URL delivery",
          ],
        },
        {
          title: "Key Impact Metrics",
          layout: "metrics" as const,
          metrics: [
            { label: "Latency", value: "< 3s", note: "Streaming synthesis" },
            { label: "Security", value: "100%", note: "RLS & private storage" },
            { label: "Formats", value: "4", note: "PDF · DOCX · XLSX · PPTX" },
          ],
        },
      ],
    }),
    render: renderPptxBuffer,
  });
}
