import { detectBrand, OTHER_BRAND } from '@/components/product/brand';

const NOT_CODE = new Set(['LED', 'TV', 'UHD', '4K', '8K', 'FHD', 'QLED', 'OLED', 'BTU', 'WI-FI', 'WIFI', 'SMART', 'INVERTER', 'NO', 'FROST', 'NEW', 'FULL', 'DC', 'GB', 'KG', 'L', 'W', 'HZ']);

/**
 * Sarlavhadagi to'liq model indeksi: "Artel HD 276 FN, 212 l" → "hd276fn", "HD276FND ECO" → "hd276fndeco".
 * Bitta harf farq qilsa ham boshqa model hisoblanadi: parametrlar faqat aynan shu modeldan olinadi.
 */
export function modelCode(title: string): { code: string; text: string } | null {
  const brand = detectBrand(title).toUpperCase();
  let run: string[] = [];
  const done = (): { code: string; text: string } | null => {
    const text = run.join(' ');
    run = [];
    const code = text.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(?<=\d)ux[a-z]{2}$/, '').replace(brand === 'ARTEL' ? /^art(?=[a-z]*\d)/ : /^$/, '');
    return code.length >= 5 && /\d/.test(code) && /[a-z]/.test(code) ? { code, text } : null;
  };
  const words = title.replace(/[,;|()"“”«»]/g, ' , ').split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const isUnitNumber = /^\d+([.,]\d+)?$/.test(w) && /^(l|л|litr\w*|литр\w*|kg|кг|btu|vt|вт|w|gb|гб|dyuym\w*|дюйм\S*|sm|см|hz|гц|,)$/i.test(words[i + 1] || '');
    if (/^[A-Z0-9][A-Z0-9/.-]*$/.test(w) && !NOT_CODE.has(w) && !isUnitNumber && (brand === OTHER_BRAND.toUpperCase() || w !== brand)) { run.push(w); continue; }
    const hit = done();
    if (hit) return hit;
  }
  return done();
}
