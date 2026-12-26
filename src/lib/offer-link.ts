import { detectBrand, OTHER_BRAND } from '@/components/product/brand';
import { classifyTitle } from './appliances';
import { modelCode, unmix } from './model-code';
import { latin } from './text-normalize';

/** Har qanday saytda: turkum, brend, qidiruv, aksiya va maqola manzillari */
const LISTING_PATH =
  /\/(category|categories|catalog|katalog|kategoriya|brand|brands|manufacturer|collections?|partners|search|poisk|blog|news|landing|promo|discount|recommended)(\/|\?|#|$)|catalog--|\/c\/\d+/i;
/** Bu do'konlarda mahsulot sahifasi faqat shu ko'rinishda bo'ladi, qolgan hamma manzil — ro'yxat */
const PRODUCT_PATH: Record<string, RegExp> = {
  'mediapark.uz': /\/products\/view\/[^/]/i,
  'texnomart.uz': /\/product\/detail\/\d/i,
  'olcha.uz': /\/product\/view\/[^/]/i,
  'glotr.uz': /-p-?\d+\/?$/i,
  'uzum.uz': /\/product\/[^/]/i,
};

/** Umumiy brendlar ro'yxatida yo'q, lekin texnika do'konlarida uchraydigan nomlar */
const MORE_BRANDS = /(?:^|[^a-z])(chayka|janome|necchi|veritas|bernina|moulinex|rowenta|panasonic|kenwood|gorenje|hansa|gefest|konig|karcher|dreame|roborock|ardesto|sonifer|thermex|delonghi|krups|vitek|redmond|scarlett|nutribullet|warmhaus|roison|mega)(?=[^a-z]|$)/;
const brandOf = (text: string): string => {
  const known = detectBrand(text);
  return known === OTHER_BRAND ? text.toLowerCase().match(MORE_BRANDS)?.[1] || OTHER_BRAND : known;
};

const slugWords = (path: string): string[] => (path.replace(/\/(feedback|characteristics|available-shops|xarakteristiki|otziv)\/?$/, '').replace(/\/+$/, '').split('/').pop() || '').toLowerCase().split(/[-_.]+/).filter(Boolean);

/** Turkum, brend, qidiruv yoki maqola sahifasi: undagi narx va rasm aniq bitta mahsulotniki emas */
export function isListingLink(link: string): boolean {
  let u: URL;
  try { u = new URL(link); } catch { return false; }
  const host = u.hostname.replace(/^www\./, '');
  const path = u.pathname;
  if (PRODUCT_PATH[host]) return !PRODUCT_PATH[host].test(path);
  if (LISTING_PATH.test(path)) return true;
  const last = slugWords(path);
  const branded = brandOf(last.join(' ')) !== OTHER_BRAND;
  if (host === 'asaxiy.uz') {
    // Mahsulot: /product/<uzun nom>. Turkum: "/product/kuhnya/aerogrili", "utyugi-2", "brand=artel", "?key=…"
    if (path.includes('=') || u.searchParams.has('key') || !/\/product\/[^/]/i.test(path)) return true;
    const name = /^\d$/.test(last[last.length - 1] || '') ? last.slice(0, -1) : last;
    return !branded && name.length <= 4 && !name.some((w) => /\d/.test(w));
  }
  // Elmakon: "/bytovaya-tehnika-ru/kondicionery/samsung/", "/philips-ru/" — papka; mahsulot nomi uzun yoki raqamli
  if (host === 'elmakon.uz') return u.searchParams.has('category_id') || (last.length <= 3 && !last.some((w) => /\d/.test(w)));
  return false;
}

/** "7kg", "1400vt", "3v1", "r32", "4k" — manzildagi o'lcham yoki texnologiya, model indeksi emas */
const NOT_INDEX = /^(\d+(kg|k?g|gr|l|litr\w*|ml|k?vt|k?w|btu|k|sm|cm|mm|m2?|ch|v|gb|tb|k?hz|gts|pa|mah|mach|bar|d|rpm|dyuym\w*|in\d|v\d|x\d+\w*)|r(22|32|134a?|290|410a?|600a?)|gen\d|wifi\d|\d+x\d+)$/;
const NOT_PREFIX = /^(art|na|do|ot|iz|dlya|seri\w*|tsvet|cvet|inv|eco|pro|max|plus|new|ten|led|tv|gk|gp|po|za|vt|btu|kg|model)$/;

/**
 * Manzil nomidagi model indekslari: "holodilnik-avalon-rf-425hs" → ["425hs"], "polaris-pvcs-1102-…" → ["pvcs1102"],
 * "kuler-artel-1745-b" → ["1745"]. Do'konning ichki raqami (oxirgi son) indeks emas.
 */
function linkCodes(words: string[]): string[] {
  const list = words.length > 1 && /^\d{3,}$/.test(words[words.length - 1]) ? words.slice(0, -1) : words;
  const out: string[] = [];
  list.forEach((w, i) => {
    if (/[a-z]/.test(w) && /\d/.test(w)) { if (w.length >= 4 && !NOT_INDEX.test(w)) out.push(w); return; }
    if (!/^\d{3,5}$/.test(w) || i === 0) return;
    const prev = list[i - 1];
    if (/^[a-z]{2,4}$/.test(prev) && !NOT_PREFIX.test(prev) && brandOf(prev) === OTHER_BRAND) out.push(prev + w);
    else if (prev === 'art' || brandOf(prev) !== OTHER_BRAND) out.push(w);
  });
  return out;
}

/** Manzil boshqa mahsulotni ko'rsatadimi: boshqa brend yoki nomda umuman uchramaydigan model indeksi. Faqat maishiy texnika uchun */
export function isOtherProductLink(link: string, title: string): boolean {
  const cls = classifyTitle(title);
  if (cls.type && !cls.type.household) return false;
  let words: string[];
  try { words = slugWords(decodeURIComponent(new URL(link).pathname)); } catch { return false; }
  const mine = latin(unmix(title)).toLowerCase();
  const brand = brandOf(mine) !== OTHER_BRAND ? brandOf(mine) : brandOf(title);
  const theirs = brandOf(words.join(' '));
  if (brand !== OTHER_BRAND && theirs !== OTHER_BRAND && theirs !== brand && !mine.includes(theirs.toLowerCase()) && !words.join(' ').includes(brand.toLowerCase())) return true;
  const code = modelCode(title)?.code || '';
  const flat = mine.replace(/[^a-z0-9]/g, '');
  if (!code && !/\d{3}/.test(flat)) return false; // nomda indeks yo'q — solishtirib bo'lmaydi
  if (code && words.join('').includes(code)) return false;
  const codes = linkCodes(words);
  return codes.length > 0 && !codes.some((c) => flat.includes(c));
}

export type BadLink = 'listing' | 'other';
/**
 * AI topgan taklifning manzili shu mahsulot sahifasimi. Do'kon kartochkasidan o'qilgan takliflar tekshirilmaydi:
 * ba'zi do'konlar nomni o'zgartirganda eski manzilni qoldiradi.
 */
export function badOfferLink(o: { url: string; title: string; aiFound: boolean }): BadLink | null {
  if (!o.aiFound || !o.url) return null;
  return isListingLink(o.url) ? 'listing' : isOtherProductLink(o.url, o.title) ? 'other' : null;
}
