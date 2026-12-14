import { NextResponse } from 'next/server';
import { deleteWord, updateWord } from '@/lib/db';
import { errorResponse, parseJsonBody } from '@/lib/api-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  if (!id) {
    return errorResponse('Geçersiz kelime kimliği.', 400);
  }

  const body = await parseJsonBody<{
    english?: string;
    turkish?: string;
    partOfSpeech?: string | null;
    notes?: string | null;
  }>(req);

  if (!body) {
    return errorResponse('Geçersiz JSON gövdesi.', 400);
  }

  try {
    const updated = updateWord(id, body);
    if (!updated) {
      return errorResponse('Kelime bulunamadı.', 404);
    }
    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'INVALID_WORD_FIELDS') {
        return errorResponse(
          'İngilizce kelime ve Türkçe anlam boş bırakılamaz.',
          400
        );
      }
      if (err.message === 'DUPLICATE_WORD') {
        return errorResponse(
          'Bu İngilizce kelime zaten sözlükte mevcut.',
          409
        );
      }
    }
    const message =
      err instanceof Error ? err.message : 'Kelime güncellenemedi.';
    return errorResponse(message, 500);
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    if (!id) {
      return errorResponse('Geçersiz kelime kimliği.', 400);
    }

    const deleted = deleteWord(id);
    if (!deleted) {
      return errorResponse('Kelime bulunamadı.', 404);
    }

    return NextResponse.json({ deletedId: id });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Kelime silinemedi.';
    return errorResponse(message, 500);
  }
}
