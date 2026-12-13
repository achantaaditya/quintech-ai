import { PDFDocument, PDFPage, rgb, StandardFonts } from "pdf-lib";
import { PdfDocumentJson } from "../schemas";

function toWinAnsiSafe(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "--")
    .replace(/\u2026/g, "...")
    .replace(/\u2192/g, "->")
    .replace(/\u2022/g, "*")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function wrapText(
  text: string,
  maxWidth: number,
  fontSize: number,
  measure: (s: string, size: number) => number
): string[] {
  const safe = toWinAnsiSafe(text);
  const words = safe.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (measure(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export async function renderPdfBuffer(docData: PdfDocumentJson): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(toWinAnsiSafe(docData.title));
  pdfDoc.setAuthor(toWinAnsiSafe(docData.author || "QUINTECH AI"));
  pdfDoc.setCreator("QUINTECH AI Document Studio");

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const PAGE_W = 595.28; // A4
  const PAGE_H = 841.89;
  const MARGIN = 48;
  const CONTENT_W = PAGE_W - MARGIN * 2;

  const colorNavy = rgb(0.05, 0.07, 0.19);
  const colorViolet = rgb(0.45, 0.24, 0.88);
  const colorCyan = rgb(0.04, 0.65, 0.78);
  const colorInk = rgb(0.12, 0.14, 0.22);
  const colorMuted = rgb(0.42, 0.46, 0.56);
  const colorBorder = rgb(0.84, 0.86, 0.92);
  const colorSoftBg = rgb(0.95, 0.96, 0.99);

  let page: PDFPage = pdfDoc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const ensureSpace = (needed: number) => {
    if (y - needed < MARGIN + 28) {
      page = pdfDoc.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;
    }
  };

  // Header Banner
  page.drawRectangle({
    x: 0,
    y: PAGE_H - 110,
    width: PAGE_W,
    height: 110,
    color: colorNavy,
  });
  page.drawRectangle({
    x: 0,
    y: PAGE_H - 114,
    width: PAGE_W,
    height: 4,
    color: colorCyan,
  });

  page.drawText(toWinAnsiSafe(`QUINTECH AI · ${docData.documentType.toUpperCase()}`), {
    x: MARGIN,
    y: PAGE_H - 34,
    size: 9,
    font: fontBold,
    color: colorCyan,
  });

  const titleLines = wrapText(docData.title, CONTENT_W, 20, (s, sz) =>
    fontBold.widthOfTextAtSize(s, sz)
  ).slice(0, 2);

  let titleY = PAGE_H - 60;
  for (const tl of titleLines) {
    page.drawText(tl, {
      x: MARGIN,
      y: titleY,
      size: 20,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
    titleY -= 24;
  }

  if (docData.subtitle) {
    page.drawText(toWinAnsiSafe(docData.subtitle.slice(0, 110)), {
      x: MARGIN,
      y: PAGE_H - 100,
      size: 10,
      font: fontRegular,
      color: rgb(0.78, 0.83, 0.95),
    });
  }

  y = PAGE_H - 134;

  // Metadata Strip
  if (docData.metadata && docData.metadata.length > 0) {
    const pairs = docData.metadata.slice(0, 6);
    const cols = 2;
    const rows = Math.ceil(pairs.length / cols);
    const boxH = rows * 22 + 14;
    ensureSpace(boxH + 10);

    page.drawRectangle({
      x: MARGIN,
      y: y - boxH,
      width: CONTENT_W,
      height: boxH,
      color: colorSoftBg,
      borderColor: colorBorder,
      borderWidth: 1,
    });

    pairs.forEach((m, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cellX = MARGIN + 12 + col * (CONTENT_W / 2);
      const cellY = y - 18 - row * 22;
      page.drawText(toWinAnsiSafe(`${m.label}: `), {
        x: cellX,
        y: cellY,
        size: 9,
        font: fontBold,
        color: colorViolet,
      });
      const labelW = fontBold.widthOfTextAtSize(toWinAnsiSafe(`${m.label}: `), 9);
      page.drawText(toWinAnsiSafe(m.value.slice(0, 40)), {
        x: cellX + labelW,
        y: cellY,
        size: 9,
        font: fontRegular,
        color: colorInk,
      });
    });

    y -= boxH + 16;
  }

  // Executive Summary
  const summaryLines = wrapText(docData.summary, CONTENT_W - 24, 10, (s, sz) =>
    fontRegular.widthOfTextAtSize(s, sz)
  );
  const sumH = summaryLines.length * 14 + 26;
  ensureSpace(sumH + 12);
  page.drawRectangle({
    x: MARGIN,
    y: y - sumH,
    width: CONTENT_W,
    height: sumH,
    color: colorSoftBg,
  });
  page.drawRectangle({
    x: MARGIN,
    y: y - sumH,
    width: 3,
    height: sumH,
    color: colorViolet,
  });

  let sumY = y - 18;
  for (const sl of summaryLines) {
    page.drawText(sl, {
      x: MARGIN + 12,
      y: sumY,
      size: 10,
      font: fontRegular,
      color: colorInk,
    });
    sumY -= 14;
  }
  y -= sumH + 20;

  // Sections
  for (const section of docData.sections) {
    ensureSpace(36);
    page.drawText(toWinAnsiSafe(section.heading), {
      x: MARGIN,
      y,
      size: 13,
      font: fontBold,
      color: colorNavy,
    });
    y -= 6;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_W - MARGIN, y },
      thickness: 1,
      color: colorBorder,
    });
    y -= 16;

    for (const para of section.paragraphs ?? []) {
      const lines = wrapText(para, CONTENT_W, 10, (s, sz) =>
        fontRegular.widthOfTextAtSize(s, sz)
      );
      for (const line of lines) {
        ensureSpace(16);
        page.drawText(line, {
          x: MARGIN,
          y,
          size: 10,
          font: fontRegular,
          color: colorInk,
        });
        y -= 14;
      }
      y -= 6;
    }

    for (const bullet of section.bullets ?? []) {
      const lines = wrapText(bullet, CONTENT_W - 18, 10, (s, sz) =>
        fontRegular.widthOfTextAtSize(s, sz)
      );
      lines.forEach((line, idx) => {
        ensureSpace(16);
        if (idx === 0) {
          page.drawText("*", {
            x: MARGIN + 4,
            y,
            size: 10,
            font: fontBold,
            color: colorViolet,
          });
        }
        page.drawText(line, {
          x: MARGIN + 16,
          y,
          size: 10,
          font: fontRegular,
          color: colorInk,
        });
        y -= 14;
      });
      y -= 3;
    }

    if (section.table) {
      const { headers, rows } = section.table;
      const colCount = Math.max(1, headers.length);
      const colW = CONTENT_W / colCount;
      const rowH = 20;

      ensureSpace(rowH * 2);
      page.drawRectangle({
        x: MARGIN,
        y: y - rowH,
        width: CONTENT_W,
        height: rowH,
        color: colorNavy,
      });

      headers.forEach((h, cIdx) => {
        page.drawText(toWinAnsiSafe(h.slice(0, 26)), {
          x: MARGIN + cIdx * colW + 6,
          y: y - 14,
          size: 8.5,
          font: fontBold,
          color: rgb(1, 1, 1),
        });
      });
      y -= rowH;

      rows.forEach((r, rIdx) => {
        ensureSpace(rowH);
        if (rIdx % 2 === 1) {
          page.drawRectangle({
            x: MARGIN,
            y: y - rowH,
            width: CONTENT_W,
            height: rowH,
            color: colorSoftBg,
          });
        }
        page.drawLine({
          start: { x: MARGIN, y: y - rowH },
          end: { x: PAGE_W - MARGIN, y: y - rowH },
          thickness: 0.5,
          color: colorBorder,
        });
        for (let cIdx = 0; cIdx < colCount; cIdx++) {
          const val = r[cIdx] ?? "";
          page.drawText(toWinAnsiSafe(val.slice(0, 28)), {
            x: MARGIN + cIdx * colW + 6,
            y: y - 14,
            size: 8.5,
            font: fontRegular,
            color: colorInk,
          });
        }
        y -= rowH;
      });
      y -= 14;
    }

    y -= 8;
  }

  // Page numbers & footer on every page
  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    const footerLabel = toWinAnsiSafe(
      docData.footerNote || "QUINTECH AI · Confidential Generated Document"
    );
    p.drawText(footerLabel, {
      x: MARGIN,
      y: 24,
      size: 8,
      font: fontRegular,
      color: colorMuted,
    });
    const pageText = `Page ${idx + 1} of ${pages.length}`;
    const pageW = fontRegular.widthOfTextAtSize(pageText, 8);
    p.drawText(pageText, {
      x: PAGE_W - MARGIN - pageW,
      y: 24,
      size: 8,
      font: fontRegular,
      color: colorMuted,
    });
  });

  return pdfDoc.save();
}
