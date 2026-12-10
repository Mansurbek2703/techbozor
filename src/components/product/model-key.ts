import type { SerpProductItem } from '@/lib/serpapi';

/**
 * Bir xil modelni turli do'konlarda topish uchun kalit: brend + model kodi (harf va raqam aralash eng uzun so'z).
 * Masalan "Samsung UE43CU7100UXRU 43" Smart TV" va "Televizor Samsung UE43CU7100" — bitta kalit.
 */
export function modelKey(title: string): string | null {
  const t = String(title || '')
    .toLowerCase()
    .replace(/[“”"'‘’`]/g, ' ')
    .replace(/[^a-z0-9а-яё\- ]+/gi, ' ');
  const words = t.split(/\s+/).filter(Boolean);
  const codes = words
    .map((w) => w.replace(/-/g, ''))
    .filter((w) => w.length >= 5 && /[a-z]/.test(w) && /\d/.test(w))
    .sort((a, b) => b.length - a.length);
  if (codes.length === 0) return null;
  // Mintaqaviy qo'shimchalarni (UXRU, /XRU va h.k.) e'tiborsiz qoldirish uchun 9 belgigacha qisqartiramiz
  return codes[0].slice(0, 9);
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
