import { NextResponse } from 'next/server';
import { getDashboardStats } from '@/lib/db';
import { errorResponse } from '@/lib/api-helpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const stats = getDashboardStats();
    return NextResponse.json(stats);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'İstatistikler alınamadı.';
    return errorResponse(message, 500);
  }
}
