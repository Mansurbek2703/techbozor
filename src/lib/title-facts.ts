import { latin } from './text-normalize';
import { classifyTitle, getAppliance } from './appliances';
import { attributesOf, facetsFor, type SpecRow } from './smart-filters';
import { filterBrand, OTHER_BRAND } from '@/components/product/brand';

/**
 * Nomdagi ekran diagonali. Faqat ekranli buyumlarda: konditsioner yoki dazmol nomidagi 'BBVCM 096"' — yopuvchi qo'shtirnoq, dyuym emas.
 * Televizor indeksi diagonal bilan boshlanadi: "49LK5100", "QE77S95D", "KD-65XE9305", "US43H3303"
 */
export function titleInch(title: string, type: string | null): number | null {
  const lt = latin(title);
  if (type ? !['tv', 'monitor', 'laptop', 'tablet', 'computer'].includes(type) : !/\b(monitor|monoblok|kompyuter|planshet|tablet|noutbuk|ipad|imac|displey|ekran)/.test(lt)) return null;
  const said = Number(lt.match(/(?:^|[^\d.])(\d{2,3})[\s-]?(?:"|″|dyuym|duym|dyum|inch)/)?.[1] || 0);
  if (said >= 7 && said <= 120) return said;
  if (type !== 'tv') return null;
  const inch = new Set(Array.from(lt.matchAll(/(?:^|[^a-z0-9])(?:[a-z]{1,3}-?)?(24|28|32|39|40|42|43|48|49|50|55|58|60|65|70|75|77|83|85|86|97|98|100)(?=[a-z]{1,4}\d)[a-z0-9]{3,}/g)).map((m) => Number(m[1])));
  return inch.size === 1 ? Array.from(inch)[0] : null;
}

/** Sarlavhaning o'zida yozilgan aniq ma'lumotlar */
export function factsFromTitle(title: string, category?: string | null): SpecRow[] {
  const type = classifyTitle(title).type || getAppliance(category);
  const rows: SpecRow[] = [];
  if (type) rows.push({ label: 'Mahsulot turi', value: type.label });
  const brand = filterBrand(title);
  if (brand !== OTHER_BRAND) rows.push({ label: 'Brend', value: brand });
  const model = title.match(/\b(?=[A-Z0-9/-]*\d)(?=[A-Z0-9/-]*[A-Z])[A-Z0-9][A-Z0-9/-]{4,}\b/)?.[0];
  if (model && !/^\d+(GB|BTU|HZ|KG|VT|W|L)$/i.test(model)) rows.push({ label: 'Model', value: model });
  const facets = facetsFor(type?.key).filter((f) => !f.filterOnly);
  const attrs = attributesOf({ title, source: '' }, facets);
  const exact: Array<[RegExp, string, (m: RegExpMatchArray) => string]> = [
    [/(?:^|[^\d.])(\d{1,4}(?:\.\d+)?)\s?(?:l|lite?r\w*)\b/, 'Hajmi', (m) => `${m[1]} litr`],
    [/(?:^|[^\d.])(\d{1,2}(?:\.\d+)?)\s?kg\b(?!\s?\/?\s?(?:min|daq|soat|ch))/, 'Sig‘imi', (m) => `${m[1]} kg`],
    [/(?:^|[^\d.])(\d{1,2}(?:[.,]\d+)?)\s?kg\s?\/?\s?(?:min|daq)/, 'Unumdorligi', (m) => `${m[1].replace(',', '.')} kg/daq`],
    [/(\d{1,2}[ .]?\d{3})\s?btu/, 'Sovutish quvvati (BTU)', (m) => m[1].replace(/[ .]/g, ' ')],
    [/(?:^|[^\da-z.,])([1-9]\d{2,3})\s?(?:vt|w)\b/, 'Quvvat', (m) => `${m[1]} Vt`],
  ];
  const lt = latin(title);
  // Isitish texnikasida quvvat nomda kilovattda yoziladi: "двухконтурный котёл 24kw"
  if (['boiler', 'water_heater', 'heater'].includes(type?.key || '')) exact.push([/(?:^|[^\d.])(\d{1,2}(?:[.,]\d{1,2})?)\s?(?:kvt|kwt?)\b/, 'Quvvat', (m) => `${m[1].replace(',', '.')} kVt`]);
  for (const [re, label, fmt] of exact) { const m = lt.match(re); if (m) rows.push({ label, value: fmt(m) }); }
  const inch = titleInch(title, type?.key || null);
  if (inch) rows.push({ label: 'Ekran diagonali', value: `${inch} dyuym` });
  for (const f of facets) {
    if (!attrs[f.id].length || ['volume', 'size', 'load', 'btu', 'power'].includes(f.id)) continue;
    rows.push({ label: f.label, value: attrs[f.id].join(', ') });
  }
  return rows;
}
