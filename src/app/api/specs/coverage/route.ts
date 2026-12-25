import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { fillStatus } from '@/lib/product-specs';

export const dynamic = 'force-dynamic';

let cache: { at: number; data: Awaited<ReturnType<typeof fillStatus>> } | null = null;

/** Texnik parametrlar qamrovi: nechta model to'lgan va qaysilari qolgan. Faqat do'konlardagi ochiq ma'lumot (nomi, havolasi). */
export async function GET(request: Request) {
  if (!rateLimit('specs-coverage', request, 60, 60 * 60 * 1000)) return NextResponse.json({ success: false }, { status: 429 });
  try {
    if (!cache || Date.now() - cache.at > 60_000) cache = { at: Date.now(), data: await fillStatus() };
    const p = new URL(request.url).searchParams;
    const offset = Math.max(0, Number(p.get('offset')) || 0);
    const limit = Math.max(0, Math.min(500, Number(p.get('limit')) || 0));
    return NextResponse.json({ success: true, count: cache.data.count, byType: cache.data.byType, left: cache.data.left.slice(offset, offset + limit) });
  } catch (e) {
    console.error('[specs/coverage]', e);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
