import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { offersOfType } from '@/lib/type-offers';

export const dynamic = 'force-dynamic';

/** Aqlli filtrlar: bir texnika turining bazadagi hamma takliflari, parametrlari bilan. Faqat do'konlardagi ochiq ma'lumot */
export async function GET(request: Request) {
  if (!rateLimit('catalog-type', request, 120, 60 * 60 * 1000)) return NextResponse.json({ success: false, offers: [] }, { status: 429 });
  try {
    const key = String(new URL(request.url).searchParams.get('key') || '').slice(0, 40);
    return NextResponse.json({ success: true, offers: await offersOfType(key) }, { headers: { 'Cache-Control': 'public, max-age=300' } });
  } catch (e) {
    console.error('[catalog/type]', e);
    return NextResponse.json({ success: false, offers: [] }, { status: 500 });
  }
}
