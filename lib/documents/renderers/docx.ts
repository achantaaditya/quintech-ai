import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { DocxDocumentJson } from "../schemas";

const HEADING_LEVEL_MAP = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
} as const;

export async function renderDocxBuffer(
  docData: DocxDocumentJson
): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [];

  // Title & Subtitle
  children.push(
    new Paragraph({
      text: docData.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 140 },
    })
  );

  if (docData.subtitle) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: docData.subtitle,
            italics: true,
            color: "4B5563",
            size: 24,
          }),
        ],
        spacing: { after: 320 },
      })
    );
  }

  for (const section of docData.sections) {
    children.push(
      new Paragraph({
        text: section.heading,
        heading: HEADING_LEVEL_MAP[section.level ?? 1],
        spacing: { before: 260, after: 120 },
      })
    );

    for (const para of section.paragraphs ?? []) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: para, size: 22 })],
          spacing: { after: 140 },
        })
      );
    }

    for (const bullet of section.bullets ?? []) {
      children.push(
        new Paragraph({
          text: bullet,
          bullet: { level: 0 },
          spacing: { after: 80 },
        })
      );
    }

    if (section.table) {
      const { headers, rows } = section.table;
      const colCount = headers.length;
      const headerRow = new TableRow({
        tableHeader: true,
        children: headers.map(
          (h) =>
            new TableCell({
              shading: {
                type: ShadingType.CLEAR,
                fill: "1E1B4B",
              },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: h,
                      bold: true,
                      color: "FFFFFF",
                      size: 20,
                    }),
                  ],
                }),
              ],
            })
        ),
      });

      const bodyRows = rows.map(
        (r, rIdx) =>
          new TableRow({
            children: Array.from({ length: colCount }, (_, cIdx) => {
              const val = r[cIdx] ?? "";
              return new TableCell({
                shading:
                  rIdx % 2 === 1
                    ? { type: ShadingType.CLEAR, fill: "F5F7FF" }
                    : undefined,
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: val, size: 20 })],
                  }),
                ],
              });
            }),
          })
      );

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
            bottom: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
            left: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
            right: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
            insideHorizontal: {
              style: BorderStyle.SINGLE,
              size: 1,
              color: "E2E8F0",
            },
            insideVertical: {
              style: BorderStyle.SINGLE,
              size: 1,
              color: "E2E8F0",
            },
          },
          rows: [headerRow, ...bodyRows],
        })
      );

      children.push(new Paragraph({ text: "", spacing: { after: 160 } }));
    }
  }

  const footerChildren: TextRun[] = [
    new TextRun({
      text: `${docData.footerText}   `,
      size: 18,
      color: "64748B",
    }),
  ];

  if (docData.includePageNumbers) {
    footerChildren.push(
      new TextRun({ text: "Page ", size: 18, color: "64748B" }),
      new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "64748B" }),
      new TextRun({ text: " of ", size: 18, color: "64748B" }),
      new TextRun({
        children: [PageNumber.TOTAL_PAGES],
        size: 18,
        color: "64748B",
      })
    );
  }

  const doc = new Document({
    creator: "QUINTECH AI",
    title: docData.title,
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: docData.headerText,
                    size: 18,
                    color: "6366F1",
                    bold: true,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: footerChildren,
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
