/**
 * Qidiruv sifati qatlami:
 *   1) analyzeIntent   — Claude (zanjir: tez Claude → Claude → OpenAI → Gemini) so'rovni tuzilgan niyatga aylantiradi
 *   2) assessResults   — har natijani moslik / narx / sahifa turi / aksessuar bo'yicha baholaydi, ishonchsizini tashlaydi
 *   3) enrichImages    — rasmi yo'q natijalarga do'kon sahifasidagi og:image
 *   4) writeAnalysis   — faqat berilgan haqiqiy ma'lumotlardan qisqa xulosa (o'ylab topmaydi)
 */
import type { SerpProductItem } from './serpapi';
import { filterBrand, OTHER_BRAND } from '@/components/product/brand';
import { classifyTitle, correctQuery, getAppliance, isCarVersion, parseQueryType, typeAccepts, APPLIANCES } from './appliances';
import { llmComplete, llmCompleteJson } from './llm';
import { badOfferLink, isListingLink } from './offer-link';

export interface SearchIntent {
  product: string;
  brand: string | null;
  model: string | null;
  queries: string[];
  requiredTerms: string[][];
  excludeTerms: string[];
  wantsAccessory: boolean;
  priceMin: number | null;
  priceMax: number | null;
  categoryKey: string | null;
  /** Texnika turi (appliances.ts kaliti): natijalar aynan shu turda bo'lishi shart */
  applianceKey?: string | null;
  /** Imlo xatosi tuzatilgan so'rov (tuzatilmagan bo'lsa null) */
  correctedQuery?: string | null;
  refinements: string[];
  confidence: number;
  source: 'llm' | 'rule';
}

export interface AssessedItem extends SerpProductItem {
  confidence: number;
  relevance: number;
}

export interface AssessmentStats {
  input: number;
  kept: number;
  dropped: Record<string, number>;
  relaxed: boolean;
}

// ---------------------------------------------------------------- matnni normallashtirish
const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh',
  ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: "o'", қ: 'q', ғ: "g'", ҳ: 'h',
};

export function normText(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/&quot;|&#0?39;|&amp;/g, ' ')
    .replace(/[‘’ʻʼ`´]/g, "'")
    .replace(/[а-яёўқғҳ]/g, (ch) => CYR[ch] ?? ch)
    .replace(/(\d)[,.](\d)/g, '$1$2')
    .replace(/[^a-z0-9'+ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "a 15", "a-15" → "a15"; "8 / 256" → "8/256" uchun bo'shliqsiz variant */
function compact(s: string): string {
  return s.replace(/\s+/g, '');
}

function stem(w: string): string {
  if (w.length > 5 && /(lari|larni|larga|lardan)$/.test(w)) return w.replace(/(lari|larni|larga|lardan)$/, '');
  if (w.length > 4 && /lar$/.test(w)) return w.slice(0, -3);
  if (w.length > 5 && /(ning|dagi|ni|ga|da|si|i)$/.test(w)) return w.replace(/(ning|dagi|ni|ga|da|si|i)$/, '');
  return w;
}

function termMatches(titleN: string, titleC: string, term: string): boolean {
  const t = normText(term);
  if (!t) return false;
  if (titleN.includes(t) || titleC.includes(compact(t))) return true;
  const st = stem(t);
  return st.length >= 3 && (titleN.includes(st) || titleC.includes(compact(st)));
}

// ---------------------------------------------------------------- qoidalar
const ACCESSORY_RE =
  /(g'?ilof|qopcha|qopqoq|chexol|chehol|xolder|holder|derjatel|himoya oyna|himoya plyonka|zashchit|zaschit|steklo|plyonk|plenk|kabel|kabel|zaryadl|adapter|pult|kronshteyn|truba|mis quvur|trigger|stilus|remeshok|bamper|nakleyk|naklayk|skin|chehl|futlyar|filtr uchun|ehtiyot qism|zapchast)/;
const LISTING_URL_RE =
  /\/(category|categories|catalog|katalog|kategoriya|brand|brands|collections?|search|poisk)(\/|\?|$)|\/products\/category|catalog--|\/c\/\d+/i;
const LISTING_TITLE_RE =
  /(otzyv|sotib oling|sotib olish|narxlari|so'mdan|marketpleys|internet[- ]?do'kon|internet[- ]?magazin|kupit v|ceny na|tseny na|yandex market$|katalog|mavjud yo'q|eksklyuziv tovarlar|muddatli to'lovga sotib|arzon narxlardagi)/;
const DIRECT_PROVIDERS = new Set(['local_sellers', 'olcha', 'asaxiy', 'maxprofit', 'glotr', 'alif', 'catalog']);

/** Yopilgan do'konlar: havolalari endi begona saytga olib boradi */
const CLOSED_STORE = /^https?:\/\/([^/]+\.)?zoodmall\./i;

function isListingPage(item: SerpProductItem): boolean {
  if (CLOSED_STORE.test(String(item.link || ''))) return true;
  const link = String(item.link || '');
  if (link.startsWith('tel:')) return false;
  const provider = (item as any).provider as string | undefined;
  if (provider && DIRECT_PROVIDERS.has(provider)) return false; // do'kon API/kartochkasidan kelgan — mahsulot
  try {
    const u = new URL(link);
    const path = u.pathname.replace(/\/+$/, '');
    if (path === '' || /^\/(uz|ru|oz|en)$/.test(path)) return true; // bosh sahifa
  } catch {
    return true;
  }
  if (LISTING_URL_RE.test(link) || isListingLink(link)) return true;
  if (provider === 'claude-web' && badOfferLink({ url: link, title: item.title, aiFound: true })) return true;
  return LISTING_TITLE_RE.test(normText(item.title));
}

const STOP = new Set(
  "uchun va bilan arzon eng yaxshi kerak sotib olmoqchiman olmoqchiman olish olaman menga bir yangi sifatli qanday qaysi narxi narx narxlari toshkent toshkentda uyga yetkazib bering kerakli".split(' ')
);
const BRANDS =
  /\b(samsung|apple|iphone|macbook|xiaomi|redmi|poco|honor|huawei|realme|oppo|vivo|tecno|infinix|lenovo|asus|acer|hp|dell|msi|lg|artel|shivaki|hofmann|ziffler|midea|haier|hisense|gree|beko|bosch|indesit|sony|philips|tefal|braun|dyson|premier|avalon|roison|vitek|polaris|redmond|immer|goodwell)\b/;

export function ruleIntent(original: string): SearchIntent {
  const fix = correctQuery(original);
  const raw = fix.query;
  const parsed = parseQueryType(raw);
  const n = normText(raw);
  const words = n.split(' ').filter((w) => w.length >= 2 && !STOP.has(w));
  const shown = filterBrand(raw);
  const brand = (n.match(BRANDS) || [])[1] || (shown !== OTHER_BRAND ? shown.toLowerCase() : null);
  const wantsAccessory = parsed.accessory || ACCESSORY_RE.test(n) || /\b(laminat|plenka|chexol|g'ilof|qopqoq)\b/.test(n);
  return {
    product: words.join(' ') || n,
    brand,
    model: null,
    queries: parsed.type && !wantsAccessory && !/[а-яё]/i.test(raw)
      ? [raw.trim(), [parsed.type.ru, ...parsed.rest.filter((w) => !STOP.has(w))].join(' ')]
      : [raw.trim()],
    applianceKey: wantsAccessory ? null : parsed.type?.key || null,
    correctedQuery: fix.corrected ? raw : null,
    // Maishiy texnikada tur sarlavhadan aniqlanadi (o'zbek/rus farqsiz) — majburiy so'zlar faqat model kodlari
    requiredTerms: parsed.type?.household && !wantsAccessory
      ? parsed.rest.filter((w) => /[a-z]/.test(w) && /\d{2,}/.test(w) && !/^\d+(kg|l|litr|gb|sm|vt|btu)$/.test(w)).slice(0, 2).map((w) => [w])
      : words.slice(0, 3).map((w) => [w]),
    excludeTerms: [],
    wantsAccessory,
    priceMin: null,
    priceMax: null,
    categoryKey: null,
    refinements: [],
    confidence: 0.4,
    source: 'rule',
  };
}

// ---------------------------------------------------------------- 1) niyat
const intentCache = new Map<string, { at: number; v: SearchIntent }>();
const INTENT_TTL = 6 * 3600e3;

const INTENT_PROMPT = `You are a shopping-intent parser for an Uzbekistan price-comparison app (stores: Olcha, Asaxiy, Uzum, Texnomart, MediaPark, Idea).
The user writes in Uzbek (Latin or Cyrillic) or Russian, often vaguely ("telefon sotib olmoqchiman") and very often with typos ("muzlagich" = "muzlatgich", "kanditsaner" = "konditsioner"). Always understand the intended product and use the correct spelling in every output field.
The app's main business is household appliances: when a word can mean an appliance or something else, prefer the appliance.
Return ONLY a JSON object:
{
 "product": short Uzbek Latin name of the product type the user wants,
 "brand": brand or null, "model": model or null,
 "queries": 1-3 short store-search phrases that find the actual product (Uzbek Latin and/or Russian, e.g. "samsung galaxy a15", "смартфон samsung a15"); do NOT include filler words like "sotib olmoqchiman", "arzon", "uchun",
 "required_terms": list of groups; a product title is relevant only if it contains at least one term from EVERY group (lowercase, include Uzbek, Russian and English spellings, e.g. [["samsung","самсунг"],["a15"]] or [["smartfon","telefon","смартфон","телефон"]]). Use only 1-2 groups, the essential ones,
 "exclude_terms": words that mark wrong items (accessories, spare parts, cases) unless the user asked for them,
 "wants_accessory": true only if the user asks for an accessory/consumable (case, film, cable, laminat for a laptop etc.),
 "price_min_som": typical lowest new retail price in Uzbekistan in UZS for what the user asks (integer) or null,
 "price_max_som": typical highest new retail price in Uzbekistan in UZS or null,
 "category_key": one of ["telefon","noutbuk","televizor","muzlatgich","kir_yuvish","konditsioner","changyutgich","elektr_choynak","mikroto'lqinli","gaz_plita","kiyim","poyabzal","aksessuar","boshqa"],
 "appliance_key": the exact product type if the user wants the device itself (not a part, cleaner or accessory for it), one of [${APPLIANCES.map((a) => `"${a.key}"`).join(',')}], else null,
 "refinements": 3-4 short Uzbek chips with CONCRETE values that narrow this product (e.g. "charm", "42 o‘lcham", "qora"); never bare attribute names like "o‘lcham", "rang", "katta",
 "confidence": 0..1 how sure you are what the user wants
}`;

const VAGUE_CHIP = /^(o'?lcham\w*|rang\w*|katta|kichik|narx\w*|brend\w*|hajm\w*|xotira|byudjet|budjet|model\w*|sifat\w*|quvvat\w*|tur|turi)$/;

export async function analyzeIntent(original: string): Promise<SearchIntent> {
  const raw = correctQuery(original).query;
  const key = normText(original);
  const hit = intentCache.get(key);
  if (hit && Date.now() - hit.at < INTENT_TTL) return hit.v;
  const fallback = ruleIntent(original);
  const r = await llmCompleteJson<any>({
    temperature: 0,
    maxTokens: 500,
    timeoutMs: 6000,
    messages: [
      { role: 'system', content: INTENT_PROMPT },
      { role: 'user', content: raw.slice(0, 300) },
    ],
  }).catch(() => null);
  if (!r?.data) return fallback;
  const d = r.data;
  const strArr = (v: any, max: number) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, max) : []);
  const groups: string[][] = Array.isArray(d.required_terms)
    ? d.required_terms.map((g: any) => strArr(Array.isArray(g) ? g : [g], 12)).filter((g: string[]) => g.length).slice(0, 3)
    : [];
  const num = (v: any) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
  let priceMin = num(d.price_min_som);
  let priceMax = num(d.price_max_som);
  if (priceMin && priceMax && priceMin > priceMax) [priceMin, priceMax] = [priceMax, priceMin];
  const wantsAccessory = Boolean(d.wants_accessory) || fallback.wantsAccessory;
  // So'rovdagi so'zdan aniqlangan tur AI taxminidan ustun; AI faqat tur so'zi yo'q bo'lsa yordam beradi ("rb37a5200")
  const applianceKey = wantsAccessory ? null : fallback.applianceKey || getAppliance(d.appliance_key)?.key || null;
  // AI boshqa texnikani tushungan bo'lsa ("suv isitgich 80 litr" → "muzlatgich"), uning so'z va shartlari ham noto'g'ri: hech biri olinmaydi
  const guessed = classifyTitle(String(d.product || '')).type;
  if (fallback.applianceKey && guessed && guessed.key !== fallback.applianceKey && !typeAccepts(fallback.applianceKey, guessed.key) && !typeAccepts(guessed.key, fallback.applianceKey)) return fallback;
  const llmQueries = strArr(d.queries, 3);
  const v: SearchIntent = {
    product: String(d.product || fallback.product).slice(0, 80),
    brand: d.brand ? String(d.brand).slice(0, 40) : fallback.brand,
    model: d.model ? String(d.model).slice(0, 60) : null,
    queries: llmQueries.length ? llmQueries : fallback.queries,
    applianceKey,
    correctedQuery: fallback.correctedQuery,
    requiredTerms: groups.length ? groups : fallback.requiredTerms,
    excludeTerms: strArr(d.exclude_terms, 15).map((x) => x.toLowerCase()),
    wantsAccessory,
    priceMin,
    priceMax,
    categoryKey: d.category_key ? String(d.category_key) : null,
    refinements: strArr(d.refinements, 6).filter((c) => !VAGUE_CHIP.test(normText(c))).slice(0, 4),
    confidence: Math.max(0, Math.min(1, Number(d.confidence) || 0.6)),
    source: 'llm',
  };
  intentCache.set(key, { at: Date.now(), v });
  if (intentCache.size > 500) intentCache.delete(intentCache.keys().next().value as string);
  return v;
}

const ACCESSORY_SYNONYMS: Array<[RegExp, string[]]> = [
  [/laminat|plenka|plyonka|himoya|film|skin|naklejka|nakleyka|stiker/, ['laminat', 'ламинат', 'plenka', 'plyonka', 'пленк', 'плёнк', 'film', 'skin', 'наклейк', 'стикер', 'винил', 'покрыти', 'himoya', 'защит']],
  [/chexol|g'ilof|gilof|qopqoq|qopcha|chehol|case|bamper/, ['chexol', "g'ilof", 'gilof', 'чехол', 'qopqoq', 'qopcha', 'case', 'бампер', 'накладк']],
  [/zaryad|adapter|kabel/, ['zaryad', 'зарядн', 'adapter', 'адаптер', 'kabel', 'кабель', 'cable']],
  [/steklo|oyna|shisha/, ['steklo', 'стекло', 'oyna', 'shisha', 'glass']],
];
/** Foydalanuvchi aksessuar so'ragan bo'lsa (macbook laminat) — aksessuar turi majburiy: aks holda noutbukning o'zi chiqadi */
function accessoryGroup(raw: string, intent: SearchIntent): string[] | null {
  if (!intent.wantsAccessory) return null;
  const n = normText(raw);
  for (const [re, syn] of ACCESSORY_SYNONYMS) if (re.test(n)) return syn;
  return null;
}

/** Aniq model topilmaganda: o'sha brend + mahsulot turi bo'yicha o'xshashlar (model guruhi olib tashlanadi) */
export function alternativeIntent(intent: SearchIntent): SearchIntent | null {
  if (!intent.model) return null;
  const model = normText(intent.model);
  const groups = intent.requiredTerms.filter((g) => !g.some((t) => { const n = normText(t); return n && (model.includes(n) || n.includes(model)); }));
  const q = [intent.brand, intent.product].filter(Boolean).join(' ').trim();
  if (!q) return null;
  return { ...intent, model: null, requiredTerms: groups, queries: [q], confidence: Math.min(intent.confidence, 0.5) };
}

// ---------------------------------------------------------------- 1b) model bo'yicha aniqlik
/** Model indeksi emas: gaz markasi, o'lcham, miqdor */
const NOT_MODEL = /^(r(22|32|134a?|290|410a?|600a?)|\d+[a-z']+|\d+x\d+\w*|wifi\d*|ip[x\d]\d|usb\d*|hdmi\d*|h1[0-4])$/;
const NOT_MODEL_PREFIX = /^(tv|led|qled|oled|lcd|uhd|mi|tcl|aux|ram|ssd|hdd|usb|wifi|btu|ta|va|dan|eng|no|to|do|ot|na|dlya|uy|uchun|smart|full|mini|pro|max|plus|note|seri\w*|gen)$/;

/** So'rovdagi model indeksi, ajratgichsiz: "Artel SE25" → "se25", "artel hs 228" → "hs228". Bo'lmasa null */
export function queryModelCode(rawQuery: string): string | null {
  const parsed = parseQueryType(rawQuery);
  const words = normText(parsed.type ? parsed.rest.join(' ') : rawQuery).split(' ').filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.length >= 3 && /[a-z]/.test(w) && /\d/.test(w) && !NOT_MODEL.test(w)) return w;
    const next = words[i + 1] || '';
    if (/^[a-z]{1,4}$/.test(w) && /^\d{2,5}[a-z]*$/.test(next) && !BRANDS.test(w) && !STOP.has(w) && !NOT_MODEL_PREFIX.test(w) && !NOT_MODEL.test(w + next) && !/^\d+(kg|l|litr\w*|gb|tb|sm|mm|vt|w|btu|hz|gts|mah|dyuym\w*|duym\w*)$/.test(next)) return w + next;
  }
  return null;
}

/** Sarlavhada aynan shu indeks bormi: "SE 25", "SE-25", "SE25K" — ha; "SE250", "P12SP2" ("p12sp" uchun) — yo'q */
export function titleHasModel(title: string, code: string): boolean {
  const parts = code.match(/[a-z']+|\d+/g) || [];
  // "ART-0660" sarlavhalarda "Artel 0660" deb ham yoziladi
  if (parts[0] === 'art' && parts.length > 1) { parts[1] = `(?:art\\s*)?${parts[1]}`; parts.shift(); }
  return new RegExp(`(^|[^a-z0-9])${parts.join('\\s*')}(?!\\d)`).test(normText(title)) || new RegExp(`(^|[^a-z])${parts.join('')}(?!\\d)`).test(compact(normText(title)));
}

/**
 * Faqat brend va model yozilganda ("Artel SE25") mahsulot turini AI taxmin qiladi va ko'p adashadi (kir yuvish mashinasi
 * o'rniga muzlatgich). Tur do'konlardagi shu indeksli sarlavhalardan olinadi: ular nima sotayotganini aniq aytadi.
 */
export function intentFromTitles(intent: SearchIntent, rawQuery: string, items: SerpProductItem[]): SearchIntent {
  const code = queryModelCode(rawQuery);
  if (!code || intent.wantsAccessory || parseQueryType(rawQuery).type) return intent;
  const brand = brandGroup(intent);
  const votes = new Map<string, number>();
  let total = 0;
  for (const item of items) {
    if (!titleHasModel(item.title, code)) continue;
    const n = normText(item.title);
    if (brand && !brand.some((b) => termMatches(n, compact(n), b))) continue;
    const cls = classifyTitle(item.title);
    if (!cls.type || cls.kind === 'accessory') continue;
    votes.set(cls.type.key, (votes.get(cls.type.key) || 0) + 1);
    total++;
  }
  const top = Array.from(votes).sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] < total * 0.6 || top[0] === intent.applianceKey) return intent;
  const type = getAppliance(top[0]);
  if (!type) return intent;
  // AI boshqa turni o'ylagan: uning narx oralig'i, so'zlari va maslahatlari ham o'sha turniki
  return { ...intent, product: type.uz, applianceKey: type.key, categoryKey: null, requiredTerms: [[code]], excludeTerms: [], priceMin: null, priceMax: null, refinements: [] };
}

/**
 * Aniq model so'ralganda: do'konlarda shu modelning o'zi bo'lsa, faqat u qoladi — boshqa modelning arzonroq narxi "eng arzon" bo'lib
 * chiqmaydi. Birortasi ham bo'lmasa, `exact: false` — ro'yxat o'xshash modellardan iborat va shunday deb aytiladi.
 */
export function onlyRequestedModel<T extends { title: string }>(items: T[], rawQuery: string): { items: T[]; exact: boolean | null } {
  const code = queryModelCode(rawQuery);
  if (!code) return { items, exact: null };
  const exact = items.filter((i) => titleHasModel(i.title, code));
  return exact.length ? { items: exact, exact: true } : { items, exact: false };
}

// ---------------------------------------------------------------- 2) baholash
/** Foydalanuvchi brend aytgan bo'lsa (artel muzlatgich, macbook laminat) — brend har doim majburiy */
function brandGroup(intent: SearchIntent): string[] | null {
  const brand = normText(intent.brand || '');
  if (!brand) return null;
  const fromTerms = intent.requiredTerms.find((g) => g.some((t) => { const n = normText(t); return n && (n.includes(brand) || brand.includes(n)); }));
  const variants = new Set<string>([brand, ...(fromTerms || [])]);
  if (brand === 'apple') ['iphone', 'macbook', 'ipad', 'airpods', 'imac'].forEach((v) => variants.add(v));
  if (brand === 'macbook' || brand === 'iphone') variants.add('apple');
  return Array.from(variants);
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** So'rovdagi aniq o'lchamlar: "50 dyuym", "55\"", "7 kg", "256 gb", "9 litr" → ['50'] ... */
export function requestedSizes(rawQuery: string): string[] {
  const q = String(rawQuery || '').toLowerCase();
  const out = new Set<string>();
  const re = /(\d{1,4})\s*(?:dyuym\w*|duym\w*|inch\w*|дюйм[а-яё]*|"|''|″|kg|кг|gb|гб|tb|тб|litr\w*|литр[а-яё]*)(?![a-zа-яё0-9])/gi;
  for (let m = re.exec(q); m; m = re.exec(q)) out.add(m[1]);
  // Birliksiz yozilgan o'lcham: "samsung televizor 55", "konditsioner 12"
  if (!out.size) {
    const type = parseQueryType(rawQuery).type?.key;
    const ok = type === 'tv' ? (n: number) => n >= 19 && n <= 110 : type === 'ac' ? (n: number) => [7, 9, 12, 18, 24, 30, 36, 48, 60].includes(n) : null;
    const bare = ok ? q.split(/[\s,]+/).filter((w) => /^\d{1,3}$/.test(w) && ok(Number(w))) : [];
    if (bare.length === 1) out.add(String(Number(bare[0])));
  }
  return Array.from(out).slice(0, 3);
}

const LITRES = /(\d{1,4})\s*(?:litr\w*|литр[а-яё]*|l|л)(?![a-zа-яё0-9])/i;
/** "muzlatgich 300 litr" → 300; boshqa so'rovda null */
export const litresAsked = (rawQuery: string): number | null => Number(String(rawQuery || '').match(LITRES)?.[1]) || null;
/** "muzlatgich 300 litr" → "muzlatgich": hajm sarlavhada kam yoziladi, shuning uchun hajmsiz ham qidiriladi */
export const withoutLitres = (rawQuery: string): string => String(rawQuery || '').replace(LITRES, ' ').replace(/\s+/g, ' ').trim();
const TITLE_LITRES = /(\d{1,4}(?:[.,]\d+)?)\s*(?:l|litr\w*)(?![a-z])/g;
/** Sarlavhada hajm yozilganmi (lotinchalangan matnda) */
export const titleLitres = (title: string): number[] => Array.from(normText(title).matchAll(TITLE_LITRES)).map((m) => Number(m[1].replace(',', '.')));

/**
 * So'rovdagi byudjet: "5 mln gacha", "3,5 million so'mgacha", "до 7 млн", "4000000 gacha".
 * Byudjet so'rovdan olib tashlanadi (do'kon qidiruviga yuborilmaydi) va natijalar shu narxdan oshmaydiganlarga saralanadi.
 */
export function extractBudget(rawQuery: string): { maxSom: number | null; query: string } {
  const q = String(rawQuery || '');
  const unit = "(?:mln|million|млн|миллион)[a-zа-яё]*";
  const som = "(?:\\s*(?:so['‘’ʻ`]?m|sum|сум)[a-zа-яё]*)?";
  const tail = "(?:\\s*(?:gacha|гача|ichida|dan\\s+arzon|dan\\s+oshmasin))?";
  const patterns: Array<[RegExp, (m: RegExpMatchArray) => number]> = [
    [new RegExp(`(?:до\\s+)?(\\d{1,3}(?:[.,]\\d{1,2})?)\\s*${unit}${som}${tail}`, 'i'), (m) => Number(m[1].replace(',', '.')) * 1e6],
    [new RegExp(`(?:до\\s+)?(\\d{1,3}(?:[ .]\\d{3}){2})${som}\\s*(?:gacha|гача|ichida)`, 'i'), (m) => Number(m[1].replace(/[ .]/g, ''))],
    [new RegExp(`(?:до\\s+)?(\\d{6,9})${som}\\s*(?:gacha|гача|ichida)`, 'i'), (m) => Number(m[1])],
  ];
  for (const [re, val] of patterns) {
    const m = q.match(re);
    if (!m) continue;
    const maxSom = Math.round(val(m));
    if (!Number.isFinite(maxSom) || maxSom < 50_000 || maxSom > 2_000_000_000) continue;
    const rest = q.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
    // So'rov faqat byudjetdan iborat bo'lsa (mahsulot nomi yo'q) — byudjet deb olinmaydi
    if (rest.length < 2) continue;
    return { maxSom, query: rest };
  }
  return { maxSom: null, query: q.trim() };
}

const SIZE_TERM = /^\d+(\s?(l|litr\w*|litrli|kg|kilo\w*|dyuym\w*|duym\w*|inch\w*|sm|btu|vt|w|m2|kv))?$/;
const GENERIC_PLURAL = /(кондиционеры|холодильники|морозильники|телевизоры|пылесосы|машины|плиты|печи|водонагреватели|обогреватели|вентиляторы|чайники|утюги|(muzlatgich|konditsioner|televizor|changyutgich|changyutkich|mashina|plita|isitgich|choynak|dazmol)lar)(?![a-zа-яё])/i;

export function assessResults(items: SerpProductItem[], intent: SearchIntent, rawQuery = '', volumes?: Map<string, number>): { items: AssessedItem[]; stats: AssessmentStats } {
  const dropped: Record<string, number> = {};
  const drop = (why: string) => { dropped[why] = (dropped[why] || 0) + 1; };
  const exclude = intent.excludeTerms.map(normText).filter(Boolean);
  const askedBrand = filterBrand(intent.brand || '');
  const brandTerms = brandGroup(intent); // foydalanuvchi brend aytgan bo'lsa — qat'iy, yengillashtirilmaydi
  const wanted = intent.wantsAccessory ? null : getAppliance(intent.applianceKey);
  // Tur so'zlari (muzlatgich/холодильник) guruhini turning o'zi almashtiradi: sarlavha tahlili aniqroq
  // AI tur nomini bo'laklab bersa ham ([["suv"], ["isitgich"]]) shunday: aks holda ruscha "Водонагреватель …" sarlavhalari tushib qoladi
  const typeWords = new Set(wanted?.household ? normText(`${wanted.uz} ${wanted.ru}`).split(' ') : []);
  const typeGroup = (g: string[]) => Boolean(wanted) && g.some((t) => {
    const c = classifyTitle(t);
    return (Boolean(c.type) && typeAccepts(wanted!.key, c.type!.key)) || (typeWords.size > 0 && normText(t).split(' ').every((w) => typeWords.has(w)));
  });
  const floor = wanted?.household ? wanted.minPrice : 0;
  const accTerms = accessoryGroup(rawQuery || intent.queries[0] || '', intent); // aksessuar so'ralsa — qat'iy

  // A. Tuzilmaviy tekshiruvlar
  const stage1: Array<{ item: SerpProductItem; rel: number; untyped?: boolean }> = [];
  const seen = new Set<string>();
  for (const item of items) {
    const price = Number(item.priceNumber) || 0;
    const tN = normText(item.title);
    const tC = compact(tN);
    const dedupe = `${compact(tN).slice(0, 60)}|${normText(item.source)}|${price}`;
    if (seen.has(dedupe)) { drop('takror'); continue; }
    seen.add(dedupe);
    // Bitta do'kon sahifasi ikki manbadan ("/oz/…" va "/ru/…") kelsa — bitta taklif
    const slug = String(item.link || '').replace(/[?#].*$/, '').replace(/\/$/, '').split('/').pop() || '';
    if (slug.length >= 12 && /[a-z]/i.test(slug)) {
      const page = `${normText(item.source)}|${slug.toLowerCase()}|${price}`;
      if (seen.has(page)) { drop('takror'); continue; }
      seen.add(page);
    }
    if (!item.title || price < 1000 || price > 5e9) { drop('narx_yaroqsiz'); continue; }
    if (isListingPage(item)) { drop('mahsulot_emas_sahifa'); continue; }
    const cls = classifyTitle(item.title);
    // Texnika UCHUN narsa (tozalagich, polka, kronshteyn) yoki boshqa turdagi buyum — hech qachon o'tmaydi
    if (!intent.wantsAccessory && cls.kind === 'accessory') { drop('aksessuar'); continue; }
    if (wanted && cls.type && !typeAccepts(wanted.key, cls.type.key)) { drop('boshqa_tur'); continue; }
    // "Кондиционеры нового поколения" — brendsiz, modelsiz umumiy e'lon: narxi aniq mahsulotniki emas
    if (wanted?.household && !/\d/.test(tN) && !BRANDS.test(tN) && filterBrand(item.title) === OTHER_BRAND && GENERIC_PLURAL.test(item.title)) { drop('umumiy_elon'); continue; }
    if (wanted?.household && isCarVersion(item.title) && !isCarVersion(rawQuery || '')) { drop('avtomobil_uchun'); continue; }
    if (floor && price < floor) { drop('narx_bu_tur_uchun_past'); continue; }
    const typed = Boolean(wanted && cls.type);
    // Turi tasdiqlangan texnikada "filtr", "pult", "kabel" — komplekt tavsifi, aksessuar emas
    if (!intent.wantsAccessory && !typed && (ACCESSORY_RE.test(tN) || exclude.some((e) => e.length >= 3 && tN.includes(e)))) {
      drop('aksessuar'); continue;
    }
    // Brend boshqacha yozilgan bo'lishi mumkin: "Чайка" — Chayka, "Kärcher" — Karcher
    if (brandTerms && !brandTerms.some((term) => termMatches(tN, tC, term)) && (askedBrand === OTHER_BRAND || filterBrand(item.title) !== askedBrand)) { drop('brend_mos_emas'); continue; }
    if (accTerms && !accTerms.some((term) => termMatches(tN, tC, term))) { drop('aksessuar_turi_mos_emas'); continue; }
    // O'lcham ("300 litr", "7 kg") alohida, A2 bosqichida tekshiriladi: AI uni majburiy so'z qilib yuborsa, sarlavhada aynan shu yozuv bo'lmaydi
    const groups = intent.requiredTerms.filter((g) => !typeGroup(g) && !(wanted?.household && g.some((t) => SIZE_TERM.test(normText(t)))));
    const matched = groups.filter((g) => g.some((term) => termMatches(tN, tC, term))).length;
    const rel = groups.length ? matched / groups.length : 1;
    // Sarlavhada tur so'zi yo'q ("LG GC-B257SSUV"): faqat so'ralgan model aynan mos kelsa ishonchli
    const untyped = Boolean(wanted) && !cls.type;
    const modelC = compact(normText(intent.model || ''));
    if (untyped && !(modelC.length >= 4 && tC.includes(modelC))) {
      if (!wanted!.household || !/[a-z]+\s?-?\d{2,}/.test(tN) || (!BRANDS.test(tN) && filterBrand(item.title) === OTHER_BRAND)) { drop('turi_aniqlanmadi'); continue; }
      stage1.push({ item, rel: Math.min(rel, 0.5), untyped: true });
      continue;
    }
    stage1.push({ item, rel });
  }

  // A2. O'lcham: so'rovda aniq o'lcham aytilgan bo'lsa ("50 dyuym", "7 kg") — sarlavhada aynan shu son bo'lishi shart.
  // Hech biri mos kelmasa filtr qo'llanmaydi (bo'sh ekran o'rniga yaqin takliflar ko'rinadi).
  const sizes = requestedSizes(rawQuery);
  if (sizes.length && !intent.wantsAccessory) {
    const fits = stage1.filter((x) => { const t = normText(x.item.title); return sizes.every((n) => {
      // Hajm (litr) modellarda aynan teng bo'lmaydi: ±12% ham mos
      if (new RegExp(`${n}\\s*(litr|литр)`, 'i').test(rawQuery)) {
        // Sarlavhada yozilmagan bo'lsa — shu modelning saqlangan parametridagi hajm
        const said = titleLitres(x.item.title);
        const saved = volumes?.get(x.item.title);
        return (said.length || !saved ? said : [saved]).some((v) => Math.abs(v - Number(n)) <= Number(n) * 0.12);
      }
      // Konditsionerda "12" — 12 000 BTU, modelda "09" ko'rinishida ham yoziladi
      if (wanted?.key === 'ac') return new RegExp(`(^|[^0-9])0?${n}(?:[ .]?000)?([^0-9]|$)`).test(t);
      return new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(t);
    }); });
    if (fits.length > 0) {
      for (const x of stage1) if (!fits.includes(x)) drop('o‘lcham_mos_emas');
      stage1.length = 0;
      stage1.push(...fits);
    }
  }

  // B. Moslik: hamma guruh mos bo'lishi shart; juda kam qolsa — yarmi mos bo'lganlar (past ishonch bilan)
  let relaxed = false;
  let stage2 = stage1.filter((x) => x.rel >= 1);
  if (stage2.length < 3) {
    const loose = stage1.filter((x) => x.rel >= 0.5);
    if (loose.length > stage2.length) { stage2 = loose; relaxed = true; }
  }
  // Texnika turi va brendi tasdiqlangan, faqat AI o'ylagan qo'shimcha so'z topilmadi: bo'sh ekran o'rniga shu turdagi takliflar
  if (!stage2.length && stage1.length && wanted?.household && !queryModelCode(rawQuery) && !intent.wantsAccessory) { stage2 = stage1.filter((x) => !x.untyped); relaxed = true; }
  for (const x of stage1) if (!stage2.includes(x)) drop('mos_emas');

  // C. Narx: niyatdagi bozor oralig'i (keng chegarada) va natijalar medianasiga nisbatan chetga chiqqanlar
  let stage3 = stage2;
  if (intent.priceMin) {
    const floor = intent.priceMin * 0.15;
    const ok = stage3.filter((x) => (x.item.priceNumber as number) >= floor);
    for (const x of stage3) if (!ok.includes(x)) drop('narx_juda_past');
    stage3 = ok;
  }
  if (intent.priceMin || intent.priceMax) {
    const lo = intent.priceMin ? intent.priceMin * 0.3 : 0;
    const hi = intent.priceMax ? intent.priceMax * 3 : Infinity;
    // AI o'ylagan quyi chegara haqiqiy arzon texnikani (589 000 so'mlik mini mashina) yashirmasin: turi sarlavhadan tasdiqlangan bo'lsa, turning o'z chegarasi yetarli
    const sure = (x: { untyped?: boolean }) => Boolean(wanted?.household) && !x.untyped;
    const inRange = stage3.filter((x) => (sure(x) || (x.item.priceNumber as number) >= lo) && (x.item.priceNumber as number) <= hi);
    if (inRange.length >= Math.min(3, stage3.length)) {
      for (const x of stage3) if (!inRange.includes(x)) drop('narx_bozor_oralig‘idan_tashqari');
      stage3 = inRange;
    }
  }
  if (stage3.length >= 4) {
    const med = median(stage3.map((x) => x.item.priceNumber as number));
    const ok = stage3.filter((x) => { const p = x.item.priceNumber as number; return p >= med / 12 && p <= med * 12; });
    for (const x of stage3) if (!ok.includes(x)) drop('narx_median_chetida');
    stage3 = ok;
  }

  // D. Ishonch darajasi
  const out: AssessedItem[] = stage3.map(({ item, rel }) => {
    const provider = (item as any).provider as string | undefined;
    const p = item.priceNumber as number;
    const inRange = (!intent.priceMin || p >= intent.priceMin * 0.6) && (!intent.priceMax || p <= intent.priceMax * 1.6);
    const hasImg = /^https?:\/\//.test(item.thumbnail || '');
    const confidence =
      0.5 * rel + (inRange ? 0.2 : 0.05) + (provider && DIRECT_PROVIDERS.has(provider) ? 0.15 : 0.05) + (hasImg ? 0.1 : 0) + 0.05;
    return { ...item, ...(wanted ? { category: classifyTitle(item.title).type?.key || wanted.key } : {}), relevance: rel, confidence: Math.round(Math.min(1, confidence) * 100) / 100 };
  });
  out.sort((a, b) => {
    const ta = a.confidence >= 0.8 ? 0 : 1;
    const tb = b.confidence >= 0.8 ? 0 : 1;
    return ta - tb || (a.priceNumber as number) - (b.priceNumber as number);
  });
  return { items: out, stats: { input: items.length, kept: out.length, dropped, relaxed } };
}

/**
 * Yakuniy ro'yxatni do'konlar bo'yicha adolatli tanlaydi: bitta do'kon (masalan 20 ta arzon taklif bilan)
 * boshqa do'konlarni siqib chiqarmasligi uchun navbatma-navbat olinadi. Tanlanganlar asl tartibida qaytadi.
 */
export function pickAcrossStores<T extends { source?: string }>(items: T[], limit: number): T[] {
  if (items.length <= limit) return items;
  const queues = new Map<string, number[]>();
  items.forEach((it, idx) => {
    const key = String(it.source || '').toLowerCase().trim() || '-';
    if (!queues.has(key)) queues.set(key, []);
    queues.get(key)!.push(idx);
  });
  const lists = Array.from(queues.values());
  const picked: number[] = [];
  for (let round = 0; picked.length < limit; round++) {
    let added = false;
    for (const q of lists) {
      if (round < q.length && picked.length < limit) { picked.push(q[round]); added = true; }
    }
    if (!added) break;
  }
  return picked.sort((a, b) => a - b).map((i) => items[i]);
}

// ---------------------------------------------------------------- 3) rasmlar
const IMG_HOSTS = /(^|\.)(uzum\.uz|texnomart\.uz|asaxiy\.uz|mediapark\.uz|olcha\.uz|alifshop\.uz|idea\.uz|ishonch\.uz|elmakon\.uz|goodzone\.uz|market\.yandex\.uz)$/;
const BAD_IMG = /(logo|favicon|home-static|placeholder|no-image|noimage|default)/i;
const imgCache = new Map<string, { at: number; v: string | null }>();

async function fetchOgImage(url: string): Promise<string | null> {
  const c = imgCache.get(url);
  if (c && Date.now() - c.at < 24 * 3600e3) return c.v;
  let v: string | null = null;
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(2500),
      // Messenjer havola-ko'rinishi (link preview) so'rovi — sahifaning ochiq og:image meta-teglari olinadi
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TelegramBot (like TwitterBot))', Accept: 'text/html' },
    });
    if (res.ok) {
      const reader = res.body?.getReader();
      let html = '';
      if (reader) {
        while (html.length < 400_000) {
          const { done, value } = await reader.read();
          if (done) break;
          html += Buffer.from(value).toString('utf8');
          if (/<\/head>/i.test(html)) break;
        }
        reader.cancel().catch(() => {});
      }
      const m =
        html.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (m && /^https:\/\//.test(m[1]) && !BAD_IMG.test(m[1])) v = m[1].replace(/&amp;/g, '&');
    }
  } catch {}
  imgCache.set(url, { at: Date.now(), v });
  if (imgCache.size > 3000) imgCache.delete(imgCache.keys().next().value as string);
  return v;
}

export async function enrichImages(items: AssessedItem[], max = 14): Promise<number> {
  const todo = items
    .filter((i) => !/^https?:\/\//.test(i.thumbnail || ''))
    .filter((i) => { try { return IMG_HOSTS.test(new URL(i.link).hostname); } catch { return false; } })
    .slice(0, max);
  let found = 0;
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: Math.min(6, queue.length) }, async () => {
      for (let it = queue.shift(); it; it = queue.shift()) {
        const img = await fetchOgImage(it.link);
        if (img) { it.thumbnail = img; it.images = [img]; found++; }
      }
    })
  );
  return found;
}

// ---------------------------------------------------------------- 4) AI xulosa
const fmt = (n: number) => `${Math.round(n).toLocaleString('uz-UZ').replace(/[, ]/g, ' ')} so‘m`;

export function factualSummary(query: string, items: AssessedItem[]): string {
  if (!items.length) return `“${query}” bo‘yicha ishonchli taklif topilmadi. So‘rovni aniqroq yozing (masalan, brend yoki model).`;
  const prices = items.map((i) => i.priceNumber as number);
  const stores = new Set(items.map((i) => i.source)).size;
  const c = items[0];
  return `${items.length} ta taklif (${stores} ta do‘kon): narxlar ${fmt(Math.min(...prices))} – ${fmt(Math.max(...prices))}, o‘rtacha ${fmt(median(prices))}. Eng arzon ishonchli taklif: ${c.title} — ${fmt(c.priceNumber as number)} (${c.source}).`;
}

/** Matnni chegaradan oshsa gap oxirida to'xtatadi (so'z o'rtasida kesilmaydi) */
export function trimToSentence(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (end >= max * 0.5) return cut.slice(0, end + 1);
  const sp = cut.lastIndexOf(' ');
  return `${cut.slice(0, sp > 0 ? sp : max).replace(/[,;:\-–]+$/, '')}…`;
}

const analysisCache = new Map<string, { at: number; v: { text: string; provider: string } }>();

/** Har do'kondagi eng arzon taklif (AI do'konlarni solishtirishi uchun), arzonidan boshlab 8 tagacha */
function cheapestPerStore(items: AssessedItem[]): Array<{ store: string; title: string; price: string; offers: number }> {
  const by = new Map<string, { best: AssessedItem; n: number }>();
  for (const i of items) {
    const cur = by.get(i.source);
    if (!cur) by.set(i.source, { best: i, n: 1 });
    else { cur.n++; if ((i.priceNumber as number) < (cur.best.priceNumber as number)) cur.best = i; }
  }
  return Array.from(by.entries())
    .map(([store, x]) => ({ store, title: x.best.title, price: fmt(x.best.priceNumber as number), offers: x.n, p: x.best.priceNumber as number }))
    .sort((a, b) => a.p - b.p)
    .slice(0, 8)
    .map(({ p, ...rest }) => rest);
}

export async function writeAnalysis(query: string, intent: SearchIntent, items: AssessedItem[], opts: { alternatives?: boolean } = {}): Promise<{ text: string; provider: string }> {
  const base = opts.alternatives && items.length
    ? `“${query}” aynan topilmadi — do‘konlarda hozir mavjud o‘xshash ${intent.brand || ''} modellari: ${factualSummary(query, items)}`
    : factualSummary(query, items);
  if (!items.length) return { text: base, provider: 'rule' };
  const prices = items.map((i) => i.priceNumber as number);
  const data = {
    user_query: query,
    understood_as: { product: intent.product, brand: intent.brand, model: intent.model },
    offers: items.length,
    stores: Array.from(new Set(items.map((i) => i.source))),
    price_min: fmt(Math.min(...prices)),
    price_median: fmt(median(prices)),
    price_max: fmt(Math.max(...prices)),
    cheapest_per_store: cheapestPerStore(items),
    top_offers: items.slice(0, 12).map((i) => ({ title: i.title, price: fmt(i.priceNumber as number), store: i.source, warranty: i.warranty || null })),
  };
  // Bir xil so'rov va bir xil takliflar uchun xulosa qayta yozilmaydi (15 daqiqa)
  const cacheKey = `${opts.alternatives ? 'a' : 'n'}|${normText(query)}|${items.length}|${items.slice(0, 12).map((i) => `${i.source}:${i.priceNumber}`).join(',')}`;
  const cached = analysisCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 15 * 60e3) return cached.v;
  const r = await llmComplete({
    temperature: 0.2,
    maxTokens: 400,
    timeoutMs: 6000,
    messages: [
      {
        role: 'system',
        content:
          (opts.alternatives
            ? "MUHIM: foydalanuvchi so'ragan aniq model do'konlarda topilmadi, quyidagilar o'sha brendning o'xshash modellari — buni birinchi gapda ochiq ayt. "
            : "Quyidagi takliflar foydalanuvchi so'raganiga mos keladi; 'topilmadi' yoki 'o'xshash' dema. ") +
          "Sen O'zbekiston maishiy texnika va elektronika bozori bo'yicha xarid maslahatchisisan. Faqat berilgan JSON ma'lumotlardan foydalan: narx, do'kon, model nomini o'ylab topma, kafolat yoki yetkazib berish haqida ma'lumot bo'lmasa da'vo qilma. O'zbek tilida (lotin), bitta paragrafda 3-4 qisqa gap (jami 600 belgidan oshmasin), raqamlash va ro'yxat ishlatma. Tartib: (1) narx oralig'i va eng arzon ishonchli taklif qaysi do'konda; (2) do'konlar orasidagi farq — cheapest_per_store bo'yicha bir xil yoki yaqin model qayerda arzonroq va farq necha so'm; (3) narxlar farqining sababi yoki nimaga e'tibor berish (ekran o'lchami, xotira hajmi, quvvat, model yili kabi — faqat sarlavhalarda ko'rinsa); (4) aniq tavsiya: narx va xususiyat nisbati bo'yicha qaysi taklif eng maqbul va nega. Narxlarni aynan berilgan ko'rinishda yoz (masalan '1 486 000 so‘m'). Markdown ishlatma.",
      },
      { role: 'user', content: JSON.stringify(data) },
    ],
  }).catch(() => null);
  const text = r?.text?.replace(/^\s*\d+[.)]\s*/gm, '').replace(/\s*\n+\s*/g, ' ').trim();
  if (!text || text.length < 40) return { text: base, provider: 'rule' };
  const v = { text: trimToSentence(text, 900), provider: r!.provider };
  analysisCache.set(cacheKey, { at: Date.now(), v });
  if (analysisCache.size > 300) analysisCache.delete(analysisCache.keys().next().value as string);
  return v;
}
