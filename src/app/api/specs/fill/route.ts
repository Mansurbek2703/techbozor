import { NextResponse } from 'next/server';
import { hasInternalKey } from '@/lib/config';
import { fillStatus, fillStep } from '@/lib/product-specs';

export const dynamic = 'force-dynamic';

/** Bozor bazasidagi texnika parametrlarini API'siz to'ldirish — faqat serverning o'zidan: scripts/fill-specs.js */
export async function POST(request: Request) {
  if (!hasInternalKey(request)) return NextResponse.json({ success: false }, { status: 403 });
  try {
    const body = await request.json().catch(() => ({}));
    if (body.action === 'step') {
      const offset = Math.max(0, Number(body.offset) || 0);
      const limit = Math.max(1, Math.min(8, Number(body.limit) || 4));
      return NextResponse.json({ success: true, ...(await fillStep(offset, limit, body.force === true)) });
    }
    return NextResponse.json({ success: true, ...(await fillStatus()) });
  } catch (e: any) {
    console.error('[specs/fill]', e);
    return NextResponse.json({ success: false, error: String(e?.message || e).slice(0, 300) }, { status: 500 });
  }
}
