import type { SerpProductItem } from '@/lib/serpapi';
import { detectBrand } from './brand';

const UNIT_RE = /^\d+([.,]\d+)?(gb|tb|mb|гб|тб|mah|мач|w|vt|вт|kvt|квт|hz|гц|btu|kg|кг|l|л|sm|см|cm|mm|мм|k|g|mp|мп|inch|дюйм|dyuym|sim|nm)$/;
const MODIFIERS = new Set(['pro', 'max', 'plus', 'ultra', 'lite', 'note', 'fe', 'mini', 'air', 'se', 'neo', 'turbo', 'prime', 'edge', 'fold', 'flip', 'slim']);

/**
 * Bir xil modelni turli do'konlarda topish uchun kalit. Faqat ANIQ bir xil model bitta kalit oladi:
 *  - uzun model kodi bo'lsa (UE43CU7100UXCE, 43UR78006LK): brend + kod (mintaqaviy qo'shimchasiz);
 *  - aks holda: brend + model so'zlari (a18, x9e, note 17 pro max, iphone 15) + xotira (6/128).
 * Xotira hajmi, o'lcham, quvvat kabi birliklar (256gb, 4k, 12000btu) hech qachon model kodi deb olinmaydi.
 */
export function modelKey(title: string): string | null {
  let t = String(title || '')
    .toLowerCase()
    .replace(/[“”"'‘’`«»]/g, ' ');
  const brand = detectBrand(title).toLowerCase();

  // Xotira konfiguratsiyasi: "6/128", "8/256gb", "12 / 512 GB" yoki faqat "128gb"
  let mem = '';
  const pair = t.match(/(\d{1,2})\s*\/\s*(\d{2,4})\s*(gb|гб|tb|тб)?/);
  if (pair) {
    mem = `${pair[1]}/${pair[2]}`;
    t = t.replace(pair[0], ' ');
  } else {
    const single = t.match(/(\d{2,4})\s*(gb|гб|tb|тб)\b/);
    if (single) {
      mem = `${single[1]}${single[2].replace('гб', 'gb').replace('тб', 'tb')}`;
      t = t.replace(single[0], ' ');
    }
  }

  const words = t
    .replace(/[^a-z0-9а-яё\-.,+ ]+/gi, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[-.,+]+|[-.,]+$/g, ''))
    .filter(Boolean);

  const parts: string[] = [];
  let longCode = '';
  for (const raw of words) {
    if (UNIT_RE.test(raw)) continue;
    const w = raw.replace(/[-.,]/g, '');
    if (!w || UNIT_RE.test(w)) continue;
    const hasLetter = /[a-zа-яё]/.test(w);
    const hasDigit = /\d/.test(w);
    if (hasLetter && hasDigit) {
      if (w.length >= 6 && w.length > longCode.length) longCode = w;
      if (w.length >= 2) parts.push(w);
    } else if (!hasLetter && hasDigit) {
      if (w.length <= 4) parts.push(w);
    } else if (MODIFIERS.has(w) || w === 'iphone' || w === 'ipad' || w === 'macbook') {
      parts.push(w);
    }
  }

  // Mintaqaviy qo'shimchalar (UXRU, UXCE va h.k.) farq qilmasligi uchun kod 9 belgigacha olinadi
  if (longCode) return `${brand}|${longCode.slice(0, 9)}`;
  if (!parts.some((p) => /\d/.test(p))) return null;
  // Faqat raqamdan iborat belgi (55, 276) yolg'iz o'zi modelni aniqlamaydi: harf-raqam kodi yoki seriya so'zi kerak
  const hasCode = parts.some((p) => /[a-zа-яё]/.test(p) && /\d/.test(p));
  const hasSeriesWord = parts.some((p) => /^[a-zа-яё]+$/.test(p));
  if (!hasCode && !hasSeriesWord) return null;
  return [brand, ...parts.slice(0, 6), mem].filter(Boolean).join('|');
}

export function groupSameModel(products: SerpProductItem[]): Map<string, SerpProductItem[]> {
  const map = new Map<string, SerpProductItem[]>();
  for (const p of products) {
    const k = modelKey(p.title);
    if (!k) continue;
    map.set(k, [...(map.get(k) || []), p]);
  }
  // Faqat kamida 2 xil do'konda uchraganlari
  for (const [k, list] of Array.from(map.entries())) {
    if (new Set(list.map((x) => x.source.toLowerCase())).size < 2) map.delete(k);
  }
  return map;
}

export function productUrl(p: SerpProductItem): string {
  return p.directUrl || p.link;
}
