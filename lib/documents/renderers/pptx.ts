import PptxGenJS from "pptxgenjs";
import { PptxDocumentJson } from "../schemas";

const ACCENT_COLORS = {
  violet: "8B5CF6",
  cyan: "06B6D4",
  gold: "F59E0B",
} as const;

export async function renderPptxBuffer(
  docData: PptxDocumentJson
): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
  pptx.author = "QUINTECH AI";
  pptx.company = "Quintech Technologies";
  pptx.title = docData.deckTitle;

  const accent = ACCENT_COLORS[docData.themeAccent ?? "violet"];
  const bgDark = "070B1E";
  const cardBg = "11183A";
  const borderCol = "312E81";
  const textLight = "F8FAFC";
  const textMuted = "94A3B8";

  docData.slides.forEach((slideData, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: bgDark };

    // Top cosmic accent rule
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.08,
      fill: { color: accent },
    });

    if (idx === 0 || slideData.layout === "title") {
      slide.addText(`QUINTECH AI · ${docData.deckType.toUpperCase()} DECK`, {
        x: 0.8,
        y: 1.5,
        w: 11.7,
        h: 0.4,
        fontSize: 12,
        bold: true,
        color: accent,
        charSpacing: 3,
      });

      slide.addText(slideData.title, {
        x: 0.8,
        y: 2.1,
        w: 11.7,
        h: 1.8,
        fontSize: 38,
        bold: true,
        color: textLight,
      });

      const sub = slideData.subtitle || docData.subtitle;
      if (sub) {
        slide.addText(sub, {
          x: 0.8,
          y: 4.1,
          w: 10.8,
          h: 1.0,
          fontSize: 18,
          color: textMuted,
        });
      }
    } else {
      slide.addText(slideData.title, {
        x: 0.7,
        y: 0.45,
        w: 11.9,
        h: 0.7,
        fontSize: 26,
        bold: true,
        color: textLight,
      });

      if (slideData.subtitle) {
        slide.addText(slideData.subtitle, {
          x: 0.7,
          y: 1.1,
          w: 11.9,
          h: 0.4,
          fontSize: 13,
          color: accent,
        });
      }

      if (slideData.layout === "two_column") {
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.7,
          y: 1.7,
          w: 5.75,
          h: 4.9,
          fill: { color: cardBg },
          line: { color: borderCol, width: 1 },
        });
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 6.85,
          y: 1.7,
          w: 5.75,
          h: 4.9,
          fill: { color: cardBg },
          line: { color: borderCol, width: 1 },
        });

        const left = (slideData.leftBullets ?? slideData.bullets ?? []).map(
          (t) => ({ text: t, options: { bullet: true, breakLine: true } })
        );
        const right = (slideData.rightBullets ?? []).map((t) => ({
          text: t,
          options: { bullet: true, breakLine: true },
        }));

        if (left.length > 0) {
          slide.addText(left, {
            x: 0.95,
            y: 1.95,
            w: 5.25,
            h: 4.4,
            fontSize: 15,
            color: textLight,
            valign: "top",
          });
        }
        if (right.length > 0) {
          slide.addText(right, {
            x: 7.1,
            y: 1.95,
            w: 5.25,
            h: 4.4,
            fontSize: 15,
            color: textLight,
            valign: "top",
          });
        }
      } else if (
        slideData.layout === "metrics" &&
        slideData.metrics &&
        slideData.metrics.length > 0
      ) {
        const cards = slideData.metrics.slice(0, 4);
        const cardW = (11.9 - (cards.length - 1) * 0.3) / cards.length;
        cards.forEach((m, cIdx) => {
          const x = 0.7 + cIdx * (cardW + 0.3);
          slide.addShape(pptx.ShapeType.roundRect, {
            x,
            y: 2.0,
            w: cardW,
            h: 2.7,
            fill: { color: cardBg },
            line: { color: accent, width: 1.2 },
          });
          slide.addText(m.label.toUpperCase(), {
            x: x + 0.2,
            y: 2.25,
            w: cardW - 0.4,
            h: 0.4,
            fontSize: 11,
            bold: true,
            color: textMuted,
          });
          slide.addText(m.value, {
            x: x + 0.2,
            y: 2.8,
            w: cardW - 0.4,
            h: 0.9,
            fontSize: 28,
            bold: true,
            color: accent,
          });
          if (m.note) {
            slide.addText(m.note, {
              x: x + 0.2,
              y: 3.85,
              w: cardW - 0.4,
              h: 0.6,
              fontSize: 11,
              color: textLight,
            });
          }
        });
      } else if (slideData.layout === "table" && slideData.table) {
        const tableRows: PptxGenJS.TableRow[] = [
          slideData.table.headers.map((h) => ({
            text: h,
            options: { bold: true, color: textLight, fill: { color: "1E1B4B" } },
          })),
          ...slideData.table.rows.slice(0, 10).map((r) =>
            r.map((cell) => ({
              text: cell,
              options: { color: textLight, fill: { color: cardBg } },
            }))
          ),
        ];

        slide.addTable(tableRows, {
          x: 0.7,
          y: 1.75,
          w: 11.9,
          fontSize: 13,
          border: { pt: 1, color: borderCol },
        });
      } else {
        const bullets = (slideData.bullets ?? []).map((t) => ({
          text: t,
          options: { bullet: true, breakLine: true },
        }));
        slide.addShape(pptx.ShapeType.roundRect, {
          x: 0.7,
          y: 1.7,
          w: 11.9,
          h: 4.9,
          fill: { color: cardBg },
          line: { color: borderCol, width: 1 },
        });
        if (bullets.length > 0) {
          slide.addText(bullets, {
            x: 1.0,
            y: 2.0,
            w: 11.3,
            h: 4.3,
            fontSize: 16,
            color: textLight,
            valign: "top",
          });
        }
      }
    }

    // Slide Footer
    slide.addText(`QUINTECH AI · ${docData.deckTitle}`, {
      x: 0.7,
      y: 7.05,
      w: 9.0,
      h: 0.3,
      fontSize: 9,
      color: textMuted,
    });
    slide.addText(`${idx + 1} / ${docData.slides.length}`, {
      x: 11.4,
      y: 7.05,
      w: 1.2,
      h: 0.3,
      fontSize: 9,
      align: "right",
      color: textMuted,
    });

    if (slideData.speakerNotes) {
      slide.addNotes(slideData.speakerNotes);
    }
  });

  const output = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.isBuffer(output)
    ? output
    : Buffer.from(output as Uint8Array);
}
