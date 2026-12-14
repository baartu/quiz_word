import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export interface PdfTableRow {
  col1: string;
  col2: string;
  col3?: string;
}

export interface SyntheticPdfPageSpec {
  lines?: string[];
  tableRows?: PdfTableRow[];
}

/**
 * Generates a real binary PDF buffer using pdf-lib for integration testing.
 */
export async function createSyntheticVocabPdf(
  pages: SyntheticPdfPageSpec[]
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (const spec of pages) {
    const page = doc.addPage([595, 842]);
    let y = 790;

    if (spec.lines) {
      for (const line of spec.lines) {
        page.drawText(line, {
          x: 50,
          y,
          size: 11,
          font,
          color: rgb(0.1, 0.1, 0.1),
        });
        y -= 20;
      }
    }

    if (spec.tableRows) {
      for (const row of spec.tableRows) {
        page.drawText(row.col1, {
          x: 50,
          y,
          size: 11,
          font,
          color: rgb(0.1, 0.1, 0.1),
        });
        if (row.col3 !== undefined) {
          page.drawText(row.col2, {
            x: 200,
            y,
            size: 11,
            font,
            color: rgb(0.1, 0.1, 0.1),
          });
          page.drawText(row.col3, {
            x: 265,
            y,
            size: 11,
            font,
            color: rgb(0.1, 0.1, 0.1),
          });
        } else {
          page.drawText(row.col2, {
            x: 240,
            y,
            size: 11,
            font,
            color: rgb(0.1, 0.1, 0.1),
          });
        }
        y -= 20;
      }
    }
  }

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
