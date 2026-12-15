import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { sanitizeRedirectPath } from "../lib/auth/redirect";
import { validateIncomingMessages } from "../lib/llm/sanitize";
import {
  docxDocumentSchema,
  pdfDocumentSchema,
  pptxDocumentSchema,
  sanitizeSpreadsheetCell,
  xlsxDocumentSchema,
} from "../lib/documents/schemas";
import { renderPdfBuffer } from "../lib/documents/renderers/pdf";
import { renderDocxBuffer } from "../lib/documents/renderers/docx";
import { renderXlsxBuffer } from "../lib/documents/renderers/xlsx";
import { renderPptxBuffer } from "../lib/documents/renderers/pptx";
import { validateAndExtractFileContent } from "../lib/files/extract";
import { resolveImageConfig } from "../lib/images/provider";
import {
  getGuestChatConfig,
  getGuestQuotaStatus,
  reserveGuestChatSlot,
} from "../lib/quota/guest";
import {
  GET as guestGetHandler,
  POST as guestPostHandler,
} from "../app/api/chat/guest/route";

async function main() {
  // 1. Redirect sanitizer
  assert.equal(sanitizeRedirectPath("https://evil.example"), "/chat");
  assert.equal(sanitizeRedirectPath("//evil.example/steal"), "/chat");
  assert.equal(sanitizeRedirectPath("/studios/pdf"), "/studios/pdf");

  // 2. Chat input validation & control-char sanitization
  const invalidModel = validateIncomingMessages({
    modelId: "unknown-model",
    messages: [{ role: "user", content: "Hello" }],
  });
  assert.equal(invalidModel.valid, false);

  const emptyMsg = validateIncomingMessages({
    modelId: "quintech-pro",
    messages: [{ role: "user", content: "\u0000\u0007   " }],
  });
  assert.equal(emptyMsg.valid, false);

  const validMsg = validateIncomingMessages({
    modelId: "quintech-pro",
    messages: [{ role: "user", content: "Hi\u0000 there" }],
  });
  assert.equal(validMsg.valid, true);
  assert.equal(validMsg.messages?.[0].content, "Hi there");

  // 3. Spreadsheet formula allowlist & cell injection escaping
  assert.equal(sanitizeSpreadsheetCell("=SUM(A1:A5)"), "'=SUM(A1:A5)");
  assert.equal(sanitizeSpreadsheetCell("+cmd|'/c calc'!A0"), "'+cmd|'/c calc'!A0");

  const validXlsx = xlsxDocumentSchema.safeParse({
    workbookTitle: "Q4 Financial Plan",
    sheets: [
      {
        name: "Summary",
        columns: [{ header: "Category" }, { header: "Amount" }],
        rows: [
          ["Compute", 1200],
          ["Storage", 450],
        ],
        formulas: [{ cell: "B4", formula: "=SUM(B2:B3)", label: "Total" }],
        summaryMetric: {
          title: "Spend Breakdown",
          categoryColumnIndex: 0,
          valueColumnIndex: 1,
        },
      },
    ],
  });
  assert.equal(validXlsx.success, true);

  const evilXlsx = xlsxDocumentSchema.safeParse({
    workbookTitle: "Bad",
    sheets: [
      {
        name: "Summary",
        columns: [{ header: "A" }],
        rows: [["x"]],
        formulas: [{ cell: "A2", formula: '=WEBSERVICE("https://evil")' }],
      },
    ],
  });
  assert.equal(evilXlsx.success, false);

  // 4. Document renderers (PDF, DOCX, XLSX, PPTX) + round-trip extraction
  const pdfDoc = pdfDocumentSchema.parse({
    title: "Quintech Architecture Report",
    documentType: "report",
    summary: "Security overview and platform metrics.",
    sections: [
      {
        heading: "Security Controls",
        paragraphs: ["All workspace endpoints validate sessions server-side."],
        bullets: ["RLS enabled on all tables", "Signed URLs for private files"],
      },
    ],
  });
  const pdfBytes = Buffer.from(await renderPdfBuffer(pdfDoc));
  assert.equal(pdfBytes.subarray(0, 5).toString("ascii"), "%PDF-");

  const docxDoc = docxDocumentSchema.parse({
    title: "Enterprise Proposal",
    sections: [
      {
        heading: "Executive Summary",
        level: 1,
        paragraphs: ["Quintech AI powers secure enterprise workflows."],
        table: { headers: ["Tier", "Quota"], rows: [["Free", "20/day"], ["Pro", "200/day"]] },
      },
    ],
  });
  const docxBytes = await renderDocxBuffer(docxDoc);
  assert.equal(docxBytes.subarray(0, 2).toString("ascii"), "PK");

  const xlsxBytes = await renderXlsxBuffer(validXlsx.data);
  assert.equal(xlsxBytes.subarray(0, 2).toString("ascii"), "PK");

  const pptxDoc = pptxDocumentSchema.parse({
    deckTitle: "Quintech AI Overview",
    deckType: "pitch",
    slides: [
      { title: "QUINTECH AI", layout: "title", subtitle: "NVIDIA Nemotron Workspace" },
      { title: "Architecture", layout: "bullets", bullets: ["Next.js App Router", "Supabase RLS"] },
      { title: "Quotas", layout: "metrics", metrics: [{ label: "Pro Chat", value: "200/day" }] },
    ],
  });
  const pptxBytes = await renderPptxBuffer(pptxDoc);
  assert.equal(pptxBytes.subarray(0, 2).toString("ascii"), "PK");

  // Round-trip server extraction
  const extractedPdf = await validateAndExtractFileContent({ fileName: "test.pdf", buffer: pdfBytes });
  assert.equal(extractedPdf.fileType, "pdf");
  assert.ok(extractedPdf.extractedText.includes("Quintech Architecture Report"));

  const extractedDocx = await validateAndExtractFileContent({ fileName: "test.docx", buffer: docxBytes });
  assert.equal(extractedDocx.fileType, "docx");
  assert.equal(extractedDocx.tables.length, 1);

  const extractedXlsx = await validateAndExtractFileContent({ fileName: "test.xlsx", buffer: xlsxBytes });
  assert.equal(extractedXlsx.fileType, "xlsx");
  assert.ok(extractedXlsx.tables.length >= 1);

  const extractedPptx = await validateAndExtractFileContent({ fileName: "test.pptx", buffer: pptxBytes });
  assert.equal(extractedPptx.fileType, "pptx");
  assert.equal(extractedPptx.pagesOrSheets, 3);

  const extractedCsv = await validateAndExtractFileContent({
    fileName: "data.csv",
    buffer: Buffer.from("Plan,Limit\nFree,20\nPro,200\n", "utf8"),
  });
  assert.equal(extractedCsv.tables[0]?.rows.length, 2);

  // Reject spoofed/corrupt uploads
  await assert.rejects(() =>
    validateAndExtractFileContent({ fileName: "fake.pdf", buffer: Buffer.from("not a pdf") })
  );
  await assert.rejects(() =>
    validateAndExtractFileContent({ fileName: "fake.docx", buffer: Buffer.from("not a zip") })
  );
  await assert.rejects(() =>
    validateAndExtractFileContent({ fileName: "nul.txt", buffer: Buffer.from([0x61, 0x00, 0x62]) })
  );

  // 5. Image config resolution
  const origProvider = process.env.IMAGE_PROVIDER;
  const origKey = process.env.IMAGE_API_KEY;
  try {
    process.env.IMAGE_PROVIDER = "none";
    delete process.env.IMAGE_API_KEY;
    assert.equal(resolveImageConfig().configured, false);

    process.env.IMAGE_PROVIDER = "nvidia";
    assert.equal(resolveImageConfig().configured, false);

    process.env.IMAGE_API_KEY = "nvapi-test-placeholder";
    const nvidiaImg = resolveImageConfig();
    assert.equal(nvidiaImg.configured, true);
    assert.equal(nvidiaImg.provider, "nvidia");
  } finally {
    if (origProvider !== undefined) process.env.IMAGE_PROVIDER = origProvider;
    else delete process.env.IMAGE_PROVIDER;
    if (origKey !== undefined) process.env.IMAGE_API_KEY = origKey;
    else delete process.env.IMAGE_API_KEY;
  }

  // 6. Guest chat test mode policy & in-memory quota enforcement
  const mutableEnv = process.env as Record<string, string | undefined>;
  const origNodeEnv = mutableEnv.NODE_ENV;
  const origVercelEnv = mutableEnv.VERCEL_ENV;
  const origGuestFlag = mutableEnv.ENABLE_GUEST_CHAT;
  const origAllowProd = mutableEnv.ALLOW_GUEST_CHAT_IN_PRODUCTION;
  const origMaxPerDay = mutableEnv.GUEST_CHAT_MAX_MESSAGES_PER_DAY;
  try {
    delete mutableEnv.ENABLE_GUEST_CHAT;
    delete mutableEnv.ALLOW_GUEST_CHAT_IN_PRODUCTION;
    delete mutableEnv.VERCEL_ENV;
    mutableEnv.NODE_ENV = "development";
    assert.equal(getGuestChatConfig().enabled, false);

    mutableEnv.ENABLE_GUEST_CHAT = "true";
    assert.equal(getGuestChatConfig().enabled, true);

    // Must stay disabled in production unless ALLOW_GUEST_CHAT_IN_PRODUCTION=true
    mutableEnv.NODE_ENV = "production";
    const prodBlocked = getGuestChatConfig();
    assert.equal(prodBlocked.enabled, false);
    assert.equal(prodBlocked.blockedByProductionSafety, true);

    mutableEnv.VERCEL_ENV = "production";
    mutableEnv.NODE_ENV = "development";
    assert.equal(getGuestChatConfig().enabled, false);

    mutableEnv.ALLOW_GUEST_CHAT_IN_PRODUCTION = "true";
    assert.equal(getGuestChatConfig().enabled, true);

    // Daily limit + refund + IP sharing enforcement
    delete mutableEnv.VERCEL_ENV;
    mutableEnv.NODE_ENV = "development";
    mutableEnv.GUEST_CHAT_MAX_MESSAGES_PER_DAY = "2";
    const ip = "198.51.100.42";
    const g1 = "11111111-1111-4111-8111-111111111111";
    const g2 = "22222222-2222-4222-8222-222222222222";

    const r1 = reserveGuestChatSlot(g1, ip);
    assert.equal(r1.allowed, true);
    if (r1.allowed) {
      assert.equal(r1.quota.dailyRemaining, 1);
      r1.release();
    }
    assert.equal(getGuestQuotaStatus(g1, ip).dailyRemaining, 2);

    const a1 = reserveGuestChatSlot(g1, ip);
    const a2 = reserveGuestChatSlot(g1, ip);
    assert.equal(a1.allowed, true);
    assert.equal(a2.allowed, true);

    // Different cookie from same IP must also hit daily limit
    const blocked = reserveGuestChatSlot(g2, ip);
    assert.equal(blocked.allowed, false);

    // Route-level GET + POST streaming + 429 enforcement in dev with no Supabase
    mutableEnv.GUEST_CHAT_MAX_MESSAGES_PER_DAY = "1";
    mutableEnv.GUEST_CHAT_MAX_MESSAGE_CHARS = "50";
    const routeIp = "203.0.113.77";
    const reqGet = new NextRequest("http://127.0.0.1:3000/api/chat/guest", {
      headers: { "x-forwarded-for": routeIp },
    });
    const resGet = await guestGetHandler(reqGet);
    assert.equal(resGet.status, 200);
    const setCookieHeader = resGet.headers.get("set-cookie") || "";
    assert.ok(setCookieHeader.includes("quintech_guest_id="));
    assert.ok(setCookieHeader.toLowerCase().includes("httponly"));

    const cookiePair = setCookieHeader.split(";")[0];
    const reqTooLong = new NextRequest("http://127.0.0.1:3000/api/chat/guest", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: cookiePair,
        "x-forwarded-for": routeIp,
      },
      body: JSON.stringify({
        modelId: "quintech-pro",
        messages: [{ role: "user", content: "x".repeat(60) }],
      }),
    });
    assert.equal((await guestPostHandler(reqTooLong)).status, 400);

    const origNv = mutableEnv.NVIDIA_API_KEY;
    delete mutableEnv.NVIDIA_API_KEY; // test deterministic streaming via dev demo fallback
    try {
      const reqOk = new NextRequest("http://127.0.0.1:3000/api/chat/guest", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookiePair,
          "x-forwarded-for": routeIp,
        },
        body: JSON.stringify({
          modelId: "quintech-pro",
          messages: [{ role: "user", content: "Hello!" }],
        }),
      });
      const resOk = await guestPostHandler(reqOk);
      assert.equal(resOk.status, 200);
      const sseText = await resOk.text();
      assert.ok(sseText.includes('"type":"delta"'));
      assert.ok(sseText.includes('"type":"done"'));

      const req429 = new NextRequest("http://127.0.0.1:3000/api/chat/guest", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookiePair,
          "x-forwarded-for": routeIp,
        },
        body: JSON.stringify({
          modelId: "quintech-pro",
          messages: [{ role: "user", content: "Second prompt" }],
        }),
      });
      assert.equal((await guestPostHandler(req429)).status, 429);
    } finally {
      if (origNv !== undefined) mutableEnv.NVIDIA_API_KEY = origNv;
      else delete mutableEnv.NVIDIA_API_KEY;
    }
  } finally {
    mutableEnv.NODE_ENV = origNodeEnv;
    mutableEnv.VERCEL_ENV = origVercelEnv;
    mutableEnv.ENABLE_GUEST_CHAT = origGuestFlag;
    mutableEnv.ALLOW_GUEST_CHAT_IN_PRODUCTION = origAllowProd;
    mutableEnv.GUEST_CHAT_MAX_MESSAGES_PER_DAY = origMaxPerDay;
  }

  console.log("ALL M11 UNIT SECURITY, RENDERER & EXTRACTOR TESTS PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
