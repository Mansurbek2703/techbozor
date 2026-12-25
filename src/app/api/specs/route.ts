import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { getProductSpecs } from '@/lib/product-specs';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (title.length < 3) return NextResponse.json({ success: false, error: 'Mahsulot nomi kerak' }, { status: 400 });
    // Davom etayotgan ishni qayta so'rash (poll) limitga kirmaydi
    if (!body.poll && !rateLimit('specs', request, 80, 60 * 60 * 1000)) {
      return NextResponse.json({ success: false, error: 'Juda ko‘p so‘rov. Birozdan keyin urinib ko‘ring.' }, { status: 429 });
    }
    if (body.poll && !rateLimit('specs-poll', request, 600, 60 * 60 * 1000)) {
      return NextResponse.json({ success: false, error: 'Juda ko‘p so‘rov. Birozdan keyin urinib ko‘ring.' }, { status: 429 });
    }
    const { data, pending } = await getProductSpecs(title, String(body.url || '').slice(0, 500), body.category ? String(body.category).slice(0, 40) : null, !body.poll);
    return NextResponse.json({ success: true, data, pending });
  } catch (e) {
    console.error('[specs]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
