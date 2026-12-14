import { NextResponse } from 'next/server';
import { getDb, getDashboardStats, resolveDbPath } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const db = getDb();
    db.prepare('SELECT 1').get();
    const stats = getDashboardStats();
    return NextResponse.json({
      ok: true,
      status: 'healthy',
      dbPath: resolveDbPath(),
      totalWords: stats.totalWords,
      totalPdfs: stats.totalPdfs,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Database health check failed';
    return NextResponse.json(
      { ok: false, status: 'unhealthy', error: message },
      { status: 500 }
    );
  }
}
