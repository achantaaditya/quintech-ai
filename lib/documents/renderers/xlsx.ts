import ExcelJS from "exceljs";
import {
  sanitizeSheetName,
  sanitizeSpreadsheetCell,
  XlsxDocumentJson,
} from "../schemas";

export async function renderXlsxBuffer(
  docData: XlsxDocumentJson
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "QUINTECH AI";
  workbook.created = new Date();
  workbook.title = docData.workbookTitle;

  const usedNames = new Set<string>();

  docData.sheets.forEach((sheetData, sIdx) => {
    let sheetName = sanitizeSheetName(sheetData.name, sIdx);
    while (usedNames.has(sheetName.toLowerCase())) {
      sheetName = sanitizeSheetName(`${sheetName.slice(0, 27)}_${sIdx + 1}`, sIdx);
    }
    usedNames.add(sheetName.toLowerCase());

    const ws = workbook.addWorksheet(sheetName, {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    const colCount = sheetData.columns.length;
    ws.columns = sheetData.columns.map((c) => ({
      header: c.header,
      key: c.header,
      width: c.width ?? Math.min(36, Math.max(14, c.header.length + 6)),
    }));

    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    headerRow.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1E1B4B" },
    };
    headerRow.alignment = { vertical: "middle", horizontal: "left" };
    headerRow.height = 24;

    const cleanRows = sheetData.rows.map((r) =>
      Array.from({ length: colCount }, (_, idx) =>
        sanitizeSpreadsheetCell(r[idx] ?? "")
      )
    );

    // Add formatted Excel Table
    ws.addTable({
      name: `Table_${sIdx + 1}`,
      ref: "A1",
      headerRow: true,
      totalsRow: false,
      style: {
        theme: "TableStyleMedium9",
        showRowStripes: true,
      },
      columns: sheetData.columns.map((c) => ({
        name: c.header,
        filterButton: true,
      })),
      rows: cleanRows,
    });

    // Apply allowlisted Excel formulas safely
    if (sheetData.formulas && sheetData.formulas.length > 0) {
      let labelOffset = cleanRows.length + 3;
      for (const f of sheetData.formulas) {
        const targetCell = ws.getCell(f.cell);
        targetCell.value = { formula: f.formula.replace(/^=/, "") };
        targetCell.font = { bold: true, color: { argb: "FF0F172A" } };
        if (f.label) {
          const rowNum = Number(f.cell.replace(/^[A-Z]+/, "")) || labelOffset;
          const colLetters = f.cell.replace(/[0-9]+$/, "");
          if (colLetters !== "A") {
            const labelCell = ws.getCell(`A${rowNum}`);
            if (!labelCell.value) {
              labelCell.value = f.label;
              labelCell.font = { bold: true };
            }
          }
          labelOffset++;
        }
      }
    }

    // Add visual metric data-bar summary sheet when summaryMetric is supplied
    // (exceljs 4.4.0 does not emit native OOXML chart XML, so we render a
    // formula-driven KPI & proportional bar table instead.)
    if (sheetData.summaryMetric) {
      const { title, categoryColumnIndex, valueColumnIndex } =
        sheetData.summaryMetric;
      if (
        categoryColumnIndex < colCount &&
        valueColumnIndex < colCount
      ) {
        const pairs = cleanRows
          .map((r) => ({
            label: String(r[categoryColumnIndex] ?? ""),
            value: Number(r[valueColumnIndex]) || 0,
          }))
          .filter((p) => p.label.length > 0)
          .slice(0, 20);

        if (pairs.length > 0) {
          const sumName = sanitizeSheetName(`${sheetName}_Summary`, sIdx + 10);
          if (!usedNames.has(sumName.toLowerCase())) {
            usedNames.add(sumName.toLowerCase());
            const sumWs = workbook.addWorksheet(sumName);
            sumWs.columns = [
              { header: title, width: 28 },
              { header: "Value", width: 16 },
              { header: "Distribution", width: 32 },
            ];
            const h = sumWs.getRow(1);
            h.font = { bold: true, color: { argb: "FFFFFFFF" } };
            h.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: "FF312E81" },
            };

            const maxVal = Math.max(1, ...pairs.map((p) => Math.abs(p.value)));
            pairs.forEach((p) => {
              const barLen = Math.max(
                1,
                Math.round((Math.abs(p.value) / maxVal) * 24)
              );
              sumWs.addRow([p.label, p.value, "|".repeat(barLen)]);
            });
          }
        }
      }
    }
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
