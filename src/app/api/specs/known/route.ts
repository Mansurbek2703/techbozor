import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { getKnownSpecs } from '@/lib/product-specs';

export const dynamic = 'force-dynamic';

/** Aqlli filtrlar uchun parametrlar: saqlangan yoki do'kon sahifasidan o'qilgan (AI chaqirilmaydi) */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (!rateLimit('specs-known', request, 60, 60 * 60 * 1000)) return NextResponse.json({ success: false, specs: {} }, { status: 429 });
    const items = (Array.isArray(body.items) ? body.items : [])
      .slice(0, 24)
      .map((i: any) => ({ title: String(i?.title || '').replace(/\s+/g, ' ').trim().slice(0, 200), url: String(i?.url || '').slice(0, 500) }))
      .filter((i: { title: string; url: string }) => i.title.length >= 3 && i.url);
    return NextResponse.json({ success: true, specs: await getKnownSpecs(items) });
  } catch (e) {
    console.error('[specs-known]', e);
    return NextResponse.json({ success: false, specs: {} }, { status: 500 });
  }
}
