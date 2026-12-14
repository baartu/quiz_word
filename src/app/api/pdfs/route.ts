import { NextResponse } from 'next/server';
import { listPdfSources } from '@/lib/db';
import { errorResponse } from '@/lib/api-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const sources = listPdfSources();
    return NextResponse.json(sources);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'PDF kaynakları listelenemedi.';
    return errorResponse(message, 500);
  }
}
