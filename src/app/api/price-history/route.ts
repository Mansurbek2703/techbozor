import { NextResponse } from 'next/server';
import { getPriceHistory } from '@/lib/storage';

export const dynamic = 'force-dynamic';

/** Mahsulot narx tarixi: faqat qidiruvlarda haqiqatda kuzatilgan narxlar (price_history) */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim().slice(0, 200);
  const days = Math.min(365, Math.max(1, Number(searchParams.get('days')) || 90));
  if (!q) return NextResponse.json({ success: false, error: 'q talab qilinadi' }, { status: 400 });
  try {
    const points = await getPriceHistory(q, days);
    // Kunlik eng past narx (barcha manbalar bo'yicha)
    const byDay = new Map<string, number>();
    for (const p of points) {
      const day = p.observedAt.slice(0, 10);
      byDay.set(day, Math.min(byDay.get(day) ?? Infinity, p.price));
    }
    const daily = Array.from(byDay.entries()).map(([day, price]) => ({ day, price }));
    return NextResponse.json({ success: true, data: { daily, sources: new Set(points.map((p) => p.source)).size, points: points.length } });
  } catch (e: any) {
    console.error('[price-history]', e?.message);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
