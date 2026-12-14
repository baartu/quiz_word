import { NextResponse } from 'next/server';
import { submitQuizSession } from '@/lib/quiz-engine';
import { errorResponse, parseJsonBody } from '@/lib/api-helpers';
import type { QuizSubmitRequest } from '@/types/vocab';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<NextResponse> {
  const body = await parseJsonBody<QuizSubmitRequest>(req);
  if (!body || !body.sessionId || !Array.isArray(body.answers)) {
    return errorResponse(
      'Geçersiz quiz gönderimi: sessionId ve answers alanları zorunludur.',
      400
    );
  }

  try {
    const result = submitQuizSession(body);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'SESSION_NOT_FOUND') {
        return errorResponse('Quiz oturumu bulunamadı.', 404);
      }
      if (err.message === 'SESSION_ALREADY_COMPLETED') {
        return errorResponse('Bu quiz oturumu zaten tamamlandı.', 409);
      }
    }
    const message =
      err instanceof Error ? err.message : 'Quiz sonuçları kaydedilemedi.';
    return errorResponse(message, 500);
  }
}
