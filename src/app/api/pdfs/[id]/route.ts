import { NextResponse } from 'next/server';
import { deletePdfSource } from '@/lib/db';
import { errorResponse } from '@/lib/api-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    if (!id) {
      return errorResponse('Geçersiz PDF kimliği.', 400);
    }

    const url = new URL(req.url);
    const keepOrphans = url.searchParams.get('keepOrphans') === 'true';

    const result = deletePdfSource(id, { keepOrphans });
    if (!result.found) {
      return errorResponse('PDF kaynağı bulunamadı.', 404);
    }

    return NextResponse.json({
      deletedPdfId: id,
      deletedOrphanWordsCount: result.deletedOrphanWordsCount,
      preservedSharedWordsCount: result.preservedSharedWordsCount,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'PDF kaynağı silinemedi.';
    return errorResponse(message, 500);
  }
}
