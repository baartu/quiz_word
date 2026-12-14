import { NextResponse } from 'next/server';
import { startQuizSession } from '@/lib/quiz-engine';
import { errorResponse, parseJsonBody } from '@/lib/api-helpers';
import type {
  QuizDirection,
  QuizMode,
  QuizSessionStartRequest,
} from '@/types/vocab';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_DIRECTIONS = new Set<QuizDirection>(['en-tr', 'tr-en', 'mixed']);
const VALID_MODES = new Set<QuizMode>(['multiple-choice', 'typing']);

export async function POST(req: Request): Promise<NextResponse> {
  const body = await parseJsonBody<QuizSessionStartRequest>(req);
  if (!body) {
    return errorResponse('Geçersiz quiz başlatma isteği.', 400);
  }

  const validSources =
    body.sourcePdfIds === 'all' || Array.isArray(body.sourcePdfIds);
  if (!validSources) {
    return errorResponse('Geçersiz kaynak PDF seçimi.', 400);
  }

  if (!VALID_DIRECTIONS.has(body.direction)) {
    return errorResponse('Geçersiz quiz yönü.', 400);
  }

  if (!VALID_MODES.has(body.mode)) {
    return errorResponse('Geçersiz quiz modu.', 400);
  }

  const questionCount =
    typeof body.questionCount === 'number' && body.questionCount > 0
      ? body.questionCount
      : 10;

  try {
    const session = startQuizSession({
      sourcePdfIds: body.sourcePdfIds,
      direction: body.direction,
      mode: body.mode,
      questionCount,
    });
    return NextResponse.json(session, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === 'NO_WORDS_AVAILABLE') {
      return errorResponse(
        'Seçili kaynaklarda quiz başlatmak için kelime bulunamadı.',
        400
      );
    }
    const message =
      err instanceof Error ? err.message : 'Quiz oturumu başlatılamadı.';
    return errorResponse(message, 500);
  }
}
