import { NextResponse } from 'next/server';
import { parsePdfBuffer } from '@/lib/pdf-parser';
import { errorResponse } from '@/lib/api-helpers';
import type { PdfParsePreview } from '@/types/vocab';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const formData = await req.formData();
    const rawEntries = [
      ...formData.getAll('files'),
      ...formData.getAll('file'),
    ];

    const files = rawEntries.filter(
      (entry): entry is File =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as File).arrayBuffer === 'function'
    );

    if (files.length === 0) {
      return errorResponse('Lütfen en az bir PDF dosyası seçin.', 400);
    }

    const previews: PdfParsePreview[] = [];

    for (const file of files) {
      const fileName = file.name || 'document.pdf';
      const isPdfName = fileName.toLowerCase().endsWith('.pdf');
      const isPdfMime =
        !file.type ||
        file.type === 'application/pdf' ||
        file.type === 'application/octet-stream';

      if (!isPdfName || !isPdfMime) {
        return errorResponse(
          `Geçersiz dosya türü: "${fileName}". Yalnızca .pdf dosyaları yüklenebilir.`,
          400
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      if (arrayBuffer.byteLength === 0) {
        return errorResponse(`"${fileName}" dosyası boş.`, 400);
      }

      const buffer = Buffer.from(arrayBuffer);
      if (!buffer.subarray(0, 5).toString('ascii').startsWith('%PDF-')) {
        return errorResponse(
          `"${fileName}" geçerli bir PDF başlığına (%PDF-) sahip değil.`,
          400
        );
      }

      const preview = await parsePdfBuffer(buffer, fileName);
      previews.push(preview);
    }

    return NextResponse.json({ previews });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'PDF dosyaları ayrıştırılırken bir hata oluştu.';
    return errorResponse(message, 500);
  }
}
