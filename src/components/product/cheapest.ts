import type { SerpProductItem } from '@/lib/serpapi';
import { canAskCheaper } from '@/lib/appliances';

/**
 * Arzonidan qimmatiga. Texnikada nomida model ko'rsatilmagan e'lon «eng arzon» deb e'lon qilinmaydi: aynan nima sotilayotgani
 * noma'lum. Bunday e'lonlardan boshqasi bo'lmasa — o'shalarning o'zi.
 */
export function byPrice(list: SerpProductItem[]): SerpProductItem[] {
  const priced = list.filter((p) => p.priceNumber);
  const named = priced.filter((p) => !canAskCheaper(p) || /\d/.test(p.title));
  return (named.length ? named : priced).slice().sort((a, b) => (a.priceNumber || 0) - (b.priceNumber || 0));
}
