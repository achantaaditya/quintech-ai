import ExcelJS from "exceljs";
import JSZip from "jszip";
import { extractText as extractPdfText } from "unpdf";
import { AllowedFileType } from "./storage";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_EXTRACTED_CHARS = 40_000;

export interface ExtractedTable {
  title: string;
  headers: string[];
  rows: string[][];
}

export interface ExtractedDocumentResult {
  fileType: Extract<
    AllowedFileType,
    "pdf" | "docx" | "txt" | "csv" | "xlsx" | "pptx"
  >;
  contentType: string;
  extractedText: string;
  tables: ExtractedTable[];
  pagesOrSheets: number;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : "";
    });
}

function isZipMagic(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    (buf[2] === 0x03 || buf[2] === 0x05) &&
    (buf[3] === 0x04 || buf[3] === 0x06)
  );
}

function isPdfMagic(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

function assertCleanTextBuffer(buf: Buffer): string {
  if (buf.includes(0x00)) {
    throw new Error("Binary NUL bytes detected; file is not valid plain text.");
  }
  const text = buf.toString("utf8");
  const controlMatches = text.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g);
  if (controlMatches && controlMatches.length > Math.max(10, text.length * 0.02)) {
    throw new Error("File contains non-text binary control sequences.");
  }
  return text.trim();
}

function parseCsvRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 120);
  return lines.map((line) => {
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

async function extractDocx(buf: Buffer): Promise<{
  text: string;
  tables: ExtractedTable[];
}> {
  const zip = await JSZip.loadAsync(buf);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Invalid DOCX archive: missing word/document.xml.");
  }
  const xml = await docFile.async("string");

  // Extract paragraphs
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
  for (const pXml of pMatches) {
    const texts = Array.from(pXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)).map(
      (m) => decodeXmlEntities(m[1])
    );
    const joined = texts.join("").trim();
    if (joined) paragraphs.push(joined);
  }

  // Extract tables
  const tables: ExtractedTable[] = [];
  const tblMatches = xml.match(/<w:tbl\b[\s\S]*?<\/w:tbl>/g) ?? [];
  tblMatches.slice(0, 8).forEach((tblXml, tIdx) => {
    const rows: string[][] = [];
    const trMatches = tblXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
    for (const trXml of trMatches.slice(0, 40)) {
      const cells: string[] = [];
      const tcMatches = trXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [];
      for (const tcXml of tcMatches.slice(0, 12)) {
        const cellTexts = Array.from(
          tcXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)
        ).map((m) => decodeXmlEntities(m[1]));
        cells.push(cellTexts.join(" ").trim());
      }
      if (cells.some((c) => c.length > 0)) rows.push(cells);
    }
    if (rows.length >= 2) {
      tables.push({
        title: `Document Table ${tIdx + 1}`,
        headers: rows[0],
        rows: rows.slice(1),
      });
    }
  });

  return { text: paragraphs.join("\n"), tables };
}

async function extractPptx(buf: Buffer): Promise<{
  text: string;
  slidesCount: number;
}> {
  const zip = await JSZip.loadAsync(buf);
  if (!zip.file("ppt/presentation.xml")) {
    throw new Error("Invalid PPTX archive: missing ppt/presentation.xml.");
  }

  const slideNames = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)/i)?.[1] || 0);
      return na - nb;
    });

  const slideBlocks: string[] = [];
  for (const name of slideNames.slice(0, 60)) {
    const xml = await zip.file(name)!.async("string");
    const runs = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map(
      (m) => decodeXmlEntities(m[1]).trim()
    );
    const cleaned = runs.filter(Boolean).join("\n");
    if (cleaned) {
      const slideNum = name.match(/slide(\d+)/i)?.[1] || "?";
      slideBlocks.push(`--- Slide ${slideNum} ---\n${cleaned}`);
    }
  }

  return { text: slideBlocks.join("\n\n"), slidesCount: slideNames.length };
}

async function extractXlsx(buf: Buffer): Promise<{
  text: string;
  tables: ExtractedTable[];
  sheetsCount: number;
}> {
  const zip = await JSZip.loadAsync(buf);
  if (!zip.file("xl/workbook.xml")) {
    throw new Error("Invalid XLSX archive: missing xl/workbook.xml.");
  }

  const wb = new ExcelJS.Workbook();
  // @ts-expect-error ExcelJS types declare Node Buffer without ArrayBufferLike variance
  await wb.xlsx.load(buf);

  const tables: ExtractedTable[] = [];
  const textLines: string[] = [];

  wb.worksheets.slice(0, 8).forEach((ws) => {
    const sheetRows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber > 100) return;
      const vals = (Array.isArray(row.values) ? row.values.slice(1) : []).map(
        (v) => {
          if (v && typeof v === "object" && "result" in v) {
            return String((v as { result?: unknown }).result ?? "");
          }
          if (v && typeof v === "object" && "text" in v) {
            return String((v as { text?: unknown }).text ?? "");
          }
          return String(v ?? "");
        }
      );
      if (vals.some((c) => c.trim().length > 0)) {
        sheetRows.push(vals.slice(0, 12));
      }
    });

    if (sheetRows.length > 0) {
      textLines.push(
        `--- Sheet: ${ws.name} ---\n${sheetRows
          .map((r) => r.join(" | "))
          .join("\n")}`
      );
      tables.push({
        title: ws.name,
        headers: sheetRows[0],
        rows: sheetRows.slice(1),
      });
    }
  });

  return {
    text: textLines.join("\n\n"),
    tables,
    sheetsCount: wb.worksheets.length,
  };
}

export async function validateAndExtractFileContent(params: {
  buffer: Buffer;
  fileName: string;
}): Promise<ExtractedDocumentResult> {
  const { buffer, fileName } = params;

  if (buffer.byteLength <= 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds maximum allowed size of 10 MB.");
  }

  const ext = fileName.toLowerCase().split(".").pop() || "";

  // Content-based validation (magic bytes + internal structure), never extension alone
  if (isPdfMagic(buffer)) {
    if (ext && ext !== "pdf") {
      throw new Error("File content is PDF but extension does not match.");
    }
    const result = await extractPdfText(new Uint8Array(buffer), {
      mergePages: true,
    });
    const text = (typeof result.text === "string" ? result.text : "").trim();
    if (!text) {
      throw new Error(
        "No selectable text could be extracted from this PDF (it may be scanned images)."
      );
    }
    return {
      fileType: "pdf",
      contentType: "application/pdf",
      extractedText: text.slice(0, MAX_EXTRACTED_CHARS),
      tables: [],
      pagesOrSheets: result.totalPages || 1,
    };
  }

  if (isZipMagic(buffer)) {
    const zip = await JSZip.loadAsync(buffer);
    if (zip.file("word/document.xml")) {
      const { text, tables } = await extractDocx(buffer);
      if (!text.trim()) throw new Error("DOCX document contains no readable text.");
      return {
        fileType: "docx",
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        extractedText: text.slice(0, MAX_EXTRACTED_CHARS),
        tables,
        pagesOrSheets: 1,
      };
    }
    if (zip.file("xl/workbook.xml")) {
      const { text, tables, sheetsCount } = await extractXlsx(buffer);
      if (!text.trim()) throw new Error("XLSX workbook contains no readable cells.");
      return {
        fileType: "xlsx",
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        extractedText: text.slice(0, MAX_EXTRACTED_CHARS),
        tables,
        pagesOrSheets: sheetsCount,
      };
    }
    if (zip.file("ppt/presentation.xml")) {
      const { text, slidesCount } = await extractPptx(buffer);
      if (!text.trim()) throw new Error("PPTX presentation contains no readable text.");
      return {
        fileType: "pptx",
        contentType:
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        extractedText: text.slice(0, MAX_EXTRACTED_CHARS),
        tables: [],
        pagesOrSheets: slidesCount,
      };
    }
    throw new Error(
      "Unsupported ZIP archive. Only DOCX, XLSX, and PPTX Office files are allowed."
    );
  }

  // Plain text / CSV validation
  if (ext !== "txt" && ext !== "csv" && ext !== "md") {
    throw new Error(
      "Unsupported or mismatched file format. Accepted formats: PDF, DOCX, TXT, CSV, XLSX, PPTX."
    );
  }

  const text = assertCleanTextBuffer(buffer);
  if (!text) {
    throw new Error("Text file contains no readable content.");
  }

  if (ext === "csv") {
    const parsed = parseCsvRows(text);
    const tables: ExtractedTable[] =
      parsed.length >= 2
        ? [{ title: fileName, headers: parsed[0], rows: parsed.slice(1) }]
        : [];
    return {
      fileType: "csv",
      contentType: "text/csv",
      extractedText: text.slice(0, MAX_EXTRACTED_CHARS),
      tables,
      pagesOrSheets: 1,
    };
  }

  return {
    fileType: "txt",
    contentType: "text/plain",
    extractedText: text.slice(0, MAX_EXTRACTED_CHARS),
    tables: [],
    pagesOrSheets: 1,
  };
}
