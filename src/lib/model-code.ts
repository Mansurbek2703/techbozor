import { detectBrand, OTHER_BRAND } from '@/components/product/brand';
import { latin, tokens } from './text-normalize';

const NOT_CODE = new Set(['LED', 'TV', 'UHD', '4K', '8K', 'FHD', 'QLED', 'OLED', 'BTU', 'WI-FI', 'WIFI', 'SMART', 'INVERTER', 'NO', 'FROST', 'NEW', 'FULL', 'DC', 'GB', 'KG', 'L', 'W', 'HZ']);

/** Bozor belgisi (EU, UZ) va o'lcham ("6.5L", "10L", "145V-265V") model indeksi emas: turli modellar bitta kalitga tushib qoladi */
const REGION = new Set(['EU', 'UZ', 'RU', 'CN', 'KR', 'GL', 'UK']);
const CAPACITY = /^(\d+[.,]\d+(L|KG|W|V|M)|\d{1,2}(L|KG)|\d+V([-/]\d+V)?)$/;
/** "55E7Q" va "55E7Q Pro" — ikki xil model, kichik harfda yozilgan bo'lsa ham */
const VARIANT = /^(pro|max|plus|lite|ultra)$/i;

/** "X10+" — "X10" emas: belgi "PLUS" so'ziga aylanadi. Energiya sinfi ("A+", "A++") tegilmaydi */
export const plusWord = (s: string): string => s.replace(/([A-Za-z0-9]*[A-Za-z0-9])\+(?=$|[\s,;|()/"'\]])/g, (all, w) => (/^[a-g]$/i.test(w) || !/\d|pro$|max$|ultra$|lite$/i.test(w) ? all : `${w} PLUS`));

/**
 * Suv isitgichda bir seriyaning 80 va 100 litrligi — ikki xil buyum: hajm model indeksida bo'lmasa, sarlavhadan olinadi.
 */
export function heaterLitres(title: string): string | null {
  return latin(title).match(/(?:^|[^\d.])(\d{1,3})\s?(?:l|litr\w*)(?![a-z])/)?.[1] || null;
}

/**
 * Sarlavhadagi to'liq model indeksi: "Artel HD 276 FN, 212 l" → "hd276fn", "HD276FND ECO" → "hd276fndeco".
 * Bitta harf farq qilsa ham boshqa model hisoblanadi: parametrlar faqat aynan shu modeldan olinadi.
 */
export function modelCode(raw: string, variants = true, regions = false): { code: string; text: string } | null {
  const title = variants ? plusWord(raw) : raw;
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
    const isUnitNumber = /^\d+([.,]\d+)?$/.test(w) && /^(l|л|litr\w*|литр\w*|kg|кг|btu|vt|вт|w|gb|гб|dyuym\w*|дюйм\S*|sm|см|hz|гц|in|в|,)$/i.test(words[i + 1] || '');
    if (variants && VARIANT.test(w) && !/^u?hd$/i.test(words[i + 1] || '') && run.length && /\d/.test(run.join('')) && /[A-Z]/.test(run.join(''))) { run.push(w.toUpperCase()); continue; }
    if (/^[A-Z0-9][A-Z0-9/.-]*$/.test(w) && (regions || !REGION.has(w)) && !CAPACITY.test(w) && !NOT_CODE.has(w) && !isUnitNumber && (brand === OTHER_BRAND.toUpperCase() || w !== brand)) { run.push(w); continue; }
    const hit = done();
    if (hit) return hit;
  }
  return done();
}

/** Mahsulotni ajratmaydigan so'zlar: turi, rangi va savdo iboralari (lotinchaga o'girilgan holda) */
const GENERIC = new RegExp(
  `^(${[
    'shveyn\\w*', 'vishivaln\\w*', 'tikuv', 'mashin\\w*', 'kon?dis\\w*', 'kondits\\w*', 'xolodiln\\w*', 'holodiln\\w*', 'muzlat[gk]ich\\w*', 'sovutgich\\w*', 'morozil\\w*',
    'robot', 'pilesos\\w*', 'changyut\\w*', 'televizor\\w*', 'tv', 'stiraln\\w*', 'kir', 'yuvish', 'avtomat\\w*', 'plit\\w*', 'gazov\\w*', 'gaz', 'duxov\\w*', 'shkaf\\w*', 'pech\\w*', 'mikrovoln\\w*', 'mikrotolqinli',
    'blender\\w*', 'myasorub\\w*', 'gosht\\w*', 'maydalagich\\w*', 'qiymalagich\\w*', 'fen\\w*', 'utyug\\w*', 'dazmol\\w*', 'toster\\w*', 'vodonagrevatel\\w*', 'suv', 'isit\\w*', 'obogrevatel\\w*', 'ventilyator\\w*',
    'nastenn\\w*', 'split', 'sistem\\w*', 'beli\\w*', 'belo\\w*', 'chern\\w*', 'cherno\\w*', 'chorn\\w*', 'ser\\w{2,3}', 'serebrist\\w*', 'krasn\\w*', 'sini\\w*', 'zelen\\w*', 'zelyon\\w*', 'bejev\\w*', 'rozov\\w*', 'fioletov\\w*', 'zolotist\\w*', 'korichnev\\w*', 'stalnoy',
    'white', 'black', 'gray', 'grey', 'silver', 'red', 'blue', 'green', 'gold', 'pink', 'oq', 'qora', 'kulrang', 'kumushrang', 'qizil', 'kok', 'yashil', 'jigarrang', 'pushti', 'oltinrang',
    'v', 'kredit', 'tashkent\\w*', 'original\\w*', 'uz', 'eu', 'dlya', 'uchun', 'i', 's',
  ].join('|')})$`
);
export const isGenericWord = (w: string): boolean => GENERIC.test(w);

/**
 * Harfli model indeksi bo'lmagan nomlar: "Кондиционер Gree Bora 12" va "Gree Bora 12 konditsioner" → "12 bora gree".
 * Tur, rang va savdo so'zlaridan boshqa HAMMA so'z saqlanadi ("Bora 12" va "Bora Inverter 12" — boshqa-boshqa). Raqamsiz nom juda umumiy — kalit berilmaydi.
 */
export function nameKey(title: string): string | null {
  if (detectBrand(title) === OTHER_BRAND) return null;
  const words = Array.from(new Set(tokens(plusWord(title)).filter((w) => w !== '|' && !GENERIC.test(w)))).sort();
  return words.length >= 2 && words.length <= 9 && words.some((w) => /\d/.test(w)) ? words.join(' ') : null;
}

/** Sahifa sarlavhasi shu nomdagi mahsulotmi: hamma so'z bor, boshqa raqamli yoki variant so'zi yo'q */
export function sameName(heading: string, title: string): boolean {
  const mine = nameKey(title)?.split(' ');
  if (!mine) return false;
  const theirs = tokens(plusWord(heading)).filter((w) => w !== '|');
  return mine.every((w) => theirs.includes(w)) && !theirs.some((w) => !mine.includes(w) && (/\d/.test(w) || /^(pro|max|plus|lite|ultra|inverter|invertor|inv)$/.test(w)));
}
