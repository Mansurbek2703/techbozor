/**
 * Do'kon mahsulot sahifasini server tomonda o'qib, matnga aylantiradi (parametrlarni ajratish uchun).
 * Xavfsizlik: faqat https va faqat ruxsat etilgan O'zbekiston do'konlari domenlari (SSRF'dan himoya).
 */
import { UZ_STORE_DOMAINS, BRAND_OFFICIAL_DOMAINS } from './uz-market';

const MAX_HTML = 2_000_000;

export function allowedPageUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(String(raw || ''));
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.port) return null;
  const h = u.hostname.toLowerCase();
  const ok = [...UZ_STORE_DOMAINS, ...BRAND_OFFICIAL_DOMAINS].some((d) => h === d || h.endsWith(`.${d}`));
  return ok ? u : null;
}

const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&#039;': '’', '&#39;': '’', '&lsquo;': '‘', '&rsquo;': '’', '&lt;': '<', '&gt;': '>', '&laquo;': '«', '&raquo;': '»' };

export function htmlToText(html: string): string {
  // JSON-LD (Product) bloklari ko'pincha eng toza manba — alohida saqlab qolamiz
  const ld = Array.from(html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi))
    .map((m) => m[1].trim())
    .filter((t) => /"@type"\s*:\s*"?Product/i.test(t))
    .join('\n')
    .slice(0, 4000);
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(svg|noscript|iframe|header|footer|nav)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(tr|li|p|div|h[1-6]|dd|dt|table|section)>/gi, '\n')
    .replace(/<(br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? ' ')
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
  return `${ld ? `JSON-LD:\n${ld}\n\n` : ''}${body}`;
}

/** Sahifa matni (eng ko'pi bilan maxChars); ochilmasa yoki ruxsat etilmagan bo'lsa null */
export async function fetchPageText(rawUrl: string, maxChars = 14000, timeoutMs = 8000): Promise<{ url: string; text: string } | null> {
  const u = allowedPageUrl(rawUrl);
  if (!u) return null;
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(u.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'uz,ru;q=0.8,en;q=0.5',
      },
    });
    // Yo'naltirishdan keyin ham ruxsat etilgan domenda qolganini tekshiramiz
    if (!res.ok || !allowedPageUrl(res.url || u.toString())) return null;
    if (!(res.headers.get('content-type') || '').toLowerCase().includes('html')) return null;
    const html = (await res.text()).slice(0, MAX_HTML);
    const text = htmlToText(html);
    if (text.length < 200) return null;
    // Parametrlar odatda sahifaning o'rtasida: "xususiyat/характеристик" so'zidan boshlab olamiz
    const idx = text.search(/xususiyat|характеристик|texnik|parametr|specification/i);
    const start = idx > 1500 ? idx - 1500 : 0;
    return { url: u.toString(), text: text.slice(start, start + maxChars) };
  } catch {
    return null;
  } finally {
    clearTimeout(tid);
  }
}
