import { NextResponse } from 'next/server';
import { createManualWord, listWords, type WordFilter } from '@/lib/db';
import { errorResponse, parseJsonBody } from '@/lib/api-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_FILTERS = new Set<WordFilter>(['all', 'weak', 'mastered']);

export async function GET(req: Request): Promise<NextResponse> {
  try {
    const url = new URL(req.url);
    const sourcePdfId = url.searchParams.get('sourcePdfId') || undefined;
    const search = url.searchParams.get('search') || undefined;
    const rawFilter = (url.searchParams.get('filter') || 'all') as WordFilter;
    const filter: WordFilter = VALID_FILTERS.has(rawFilter) ? rawFilter : 'all';

    const words = listWords({ sourcePdfId, search, filter });
    return NextResponse.json(words);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Kelimeler listelenemedi.';
    return errorResponse(message, 500);
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  const body = await parseJsonBody<{
    english?: string;
    turkish?: string;
    partOfSpeech?: string;
    notes?: string;
    sourcePdfId?: string;
  }>(req);

  if (!body || !body.english?.trim() || !body.turkish?.trim()) {
    return errorResponse(
      'İngilizce kelime ve Türkçe anlam alanları zorunludur.',
      400
    );
  }

  try {
    const word = createManualWord({
      english: body.english,
      turkish: body.turkish,
      partOfSpeech: body.partOfSpeech,
      notes: body.notes,
      sourcePdfId: body.sourcePdfId,
    });
    return NextResponse.json(word, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('PDF_NOT_FOUND:')) {
      return errorResponse('Belirtilen kaynak PDF bulunamadı.', 404);
    }
    const message =
      err instanceof Error ? err.message : 'Kelime eklenemedi.';
    return errorResponse(message, 500);
  }
}
