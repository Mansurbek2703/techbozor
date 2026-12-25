import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { sharedResult } from '@/lib/chunked';
import { fillStatus } from '@/lib/product-specs';

export const dynamic = 'force-dynamic';

/** Manzil ochiq, hisob esa og'ir: eskirgan natija darhol beriladi, yangisi orqada bitta marta hisoblanadi */
const status = sharedResult(fillStatus, 5 * 60_000);

/** Texnik parametrlar qamrovi: nechta model to'lgan va qaysilari qolgan. Faqat do'konlardagi ochiq ma'lumot (nomi, havolasi). */
export async function GET(request: Request) {
  if (!rateLimit('specs-coverage', request, 60, 60 * 60 * 1000)) return NextResponse.json({ success: false }, { status: 429 });
  try {
    const data = await status.get(true);
    const p = new URL(request.url).searchParams;
    const offset = Math.max(0, Number(p.get('offset')) || 0);
    const limit = Math.max(0, Math.min(500, Number(p.get('limit')) || 0));
    return NextResponse.json({ success: true, count: data.count, byType: data.byType, left: data.left.slice(offset, offset + limit) });
  } catch (e) {
    console.error('[specs/coverage]', e);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
