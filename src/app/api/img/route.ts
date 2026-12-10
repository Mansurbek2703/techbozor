import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { UZ_STORE_DOMAINS } from '@/lib/uz-market';

export const dynamic = 'force-dynamic';

/** Rasm proksisi faqat ma'lum do'konlarning rasm serverlari uchun (SSRF'dan himoya: qat'iy ro'yxat, faqat https) */
const EXTRA_IMAGE_HOSTS = ['olcha.uz', 'asaxiy.uz', 'uzum.uz', 'texnomart.uz', 'mediapark.uz', 'maxprofit.uz'];
const MAX_BYTES = 6 * 1024 * 1024;

function allowedHost(host: string): string | null {
  const h = host.toLowerCase();
  for (const d of [...EXTRA_IMAGE_HOSTS, ...UZ_STORE_DOMAINS]) {
    if (h === d || h.endsWith(`.${d}`)) return d;
  }
  return null;
}

export async function GET(request: Request) {
  if (!rateLimit('img', request, 600, 10 * 60 * 1000)) return new NextResponse(null, { status: 429 });
  const raw = new URL(request.url).searchParams.get('u') || '';
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const domain = target.protocol === 'https:' && !target.username && !target.port ? allowedHost(target.hostname) : null;
  if (!domain) return new NextResponse(null, { status: 400 });

  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(target.toString(), {
      signal: controller.signal,
      redirect: 'error',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
        Referer: `https://${domain}/`,
      },
    });
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !type.startsWith('image/') || type.includes('svg')) return new NextResponse(null, { status: 404 });
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_BYTES) return new NextResponse(null, { status: 413 });
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return new NextResponse(null, { status: 413 });
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=86400, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  } finally {
    clearTimeout(tid);
  }
}
