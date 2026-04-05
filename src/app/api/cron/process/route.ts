import { NextRequest, NextResponse } from 'next/server';
import { processQueue } from '@/lib/queue/processor';

export const maxDuration = 300; // 5 minutes max for Pro plan
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  // Verify cron secret
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 500 });
  }
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await processQueue();
    return NextResponse.json({
      success: true,
      ...result,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Cron processing error:', error);
    return NextResponse.json(
      { error: 'Queue processing failed', details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
