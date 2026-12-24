import { NextResponse } from 'next/server';
import { hasInternalKey } from '@/lib/config';
import { getAnthropicModel, hasAnthropic } from '@/lib/anthropic';
import { startRun, getRun, finishRun, seedTasks, taskCounts, catalogStats } from '@/lib/catalog';
import { collectStep } from '@/lib/catalog-collector';

export const dynamic = 'force-dynamic';

/**
 * Bozor bazasini yig'ish — faqat serverning o'zidan (ichki kalit bilan) chaqiriladi: scripts/collect-catalog.js.
 *   start  {minutes, budgetUsd, model?} — navbatni to'ldiradi va seans ochadi (muddat + xarajat chegarasi)
 *   step   {runId, lane: 'ai'|'stores'} — navbatdagi bitta vazifani bajaradi
 *   status {runId?}                     — seans sarfi, navbat holati, bazadagi sonlar
 *   stop   {runId}
 */
export async function POST(request: Request) {
  if (!hasInternalKey(request)) return NextResponse.json({ success: false }, { status: 403 });
  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || 'status');

    if (action === 'start') {
      if (!hasAnthropic()) return NextResponse.json({ success: false, error: 'ANTHROPIC_API_KEY sozlanmagan' }, { status: 503 });
      const minutes = Math.max(1, Math.min(24 * 60, Number(body.minutes) || 120));
      const budgetUsd = Math.max(0.5, Math.min(2000, Number(body.budgetUsd) || 0));
      const model = String(body.model || getAnthropicModel()).slice(0, 60);
      const seeded = await seedTasks();
      const run = await startRun({ model, budgetUsd, minutes, note: body.note ? String(body.note).slice(0, 200) : undefined });
      return NextResponse.json({ success: true, run, seeded });
    }

    if (action === 'step') {
      const lane = body.lane === 'stores' ? 'stores' : 'ai';
      const outcome = await collectStep(Number(body.runId), lane);
      return NextResponse.json({ success: true, outcome });
    }

    if (action === 'stop') {
      await finishRun(Number(body.runId), String(body.reason || 'stopped').slice(0, 30));
      return NextResponse.json({ success: true });
    }

    const [run, tasks, stats] = await Promise.all([getRun(body.runId ? Number(body.runId) : undefined), taskCounts(), catalogStats()]);
    return NextResponse.json({ success: true, run, tasks, stats });
  } catch (e: any) {
    console.error('[catalog/collect]', e);
    return NextResponse.json({ success: false, error: String(e?.message || e).slice(0, 300) }, { status: 500 });
  }
}
