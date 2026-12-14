import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { writeAnalysis, ruleIntent, type AssessedItem } from '@/lib/search-quality';

/**
 * Qidiruv natijalari uchun AI xulosasi — takliflar ekranga chiqqandan keyin alohida so'raladi,
 * shunda mijoz AI yozishini kutmasdan narxlarni darhol ko'radi.
 * Xulosa faqat yuborilgan takliflar asosida yoziladi (narx/do'kon o'ylab topilmaydi).
 */
export async function POST(request: Request) {
  try {
    if (!rateLimit('ai-summary', request, 120, 60 * 60 * 1000)) {
      return NextResponse.json({ success: false, error: 'So‘rovlar juda ko‘p' }, { status: 429 });
    }
    const body = await request.json().catch(() => null);
    const query = typeof body?.query === 'string' ? body.query.trim().slice(0, 200) : '';
    const rawItems: unknown[] = Array.isArray(body?.products) ? body.products.slice(0, 30) : [];
    const items: AssessedItem[] = [];
    for (const r of rawItems as any[]) {
      const title = typeof r?.title === 'string' ? r.title.trim().slice(0, 200) : '';
      const source = typeof r?.source === 'string' ? r.source.trim().slice(0, 60) : '';
      const price = Number(r?.priceNumber);
      if (!title || !source || !Number.isFinite(price) || price < 1000 || price > 5e9) continue;
      items.push({ title, source, priceNumber: Math.round(price), warranty: typeof r?.warranty === 'string' ? r.warranty.slice(0, 80) : undefined } as AssessedItem);
    }
    if (!query || items.length === 0) {
      return NextResponse.json({ success: false, error: 'So‘rov yoki takliflar yo‘q' }, { status: 400 });
    }
    const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
    const base = ruleIntent(query);
    const u = body?.understood || {};
    const intent = { ...base, product: str(u.product, 80) || base.product, brand: str(u.brand, 40) || base.brand, model: str(u.model, 60) };
    items.sort((a, b) => (a.priceNumber as number) - (b.priceNumber as number));
    const analysis = await writeAnalysis(query, intent, items, { alternatives: body?.alternatives === true });
    return NextResponse.json({ success: true, text: analysis.text, provider: analysis.provider });
  } catch (error: any) {
    console.error('[ai-summary]', error?.message || error);
    return NextResponse.json({ success: false, error: 'Xulosa tayyorlab bo‘lmadi' }, { status: 500 });
  }
}
