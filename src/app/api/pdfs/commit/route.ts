import { NextResponse } from 'next/server';
import { commitUploads } from '@/lib/db';
import { errorResponse, parseJsonBody } from '@/lib/api-helpers';
import type { CommitUploadPayload } from '@/types/vocab';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<NextResponse> {
  const body = await parseJsonBody<CommitUploadPayload>(req);
  if (!body || !Array.isArray(body.uploads) || body.uploads.length === 0) {
    return errorResponse(
      'Geçersiz yükleme verisi: en az bir PDF yüklemesi gereklidir.',
      400
    );
  }

  for (const upload of body.uploads) {
    if (
      !upload ||
      typeof upload.sourcePdfName !== 'string' ||
      !Array.isArray(upload.items)
    ) {
      return errorResponse(
        'Her PDF yüklemesi sourcePdfName ve items alanlarını içermelidir.',
        400
      );
    }
  }

  try {
    const result = commitUploads(body);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Kelimeler veritabanına kaydedilemedi.';
    return errorResponse(message, 500);
  }
}
