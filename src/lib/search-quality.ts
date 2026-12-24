/**
 * Qidiruv sifati qatlami:
 *   1) analyzeIntent   — Claude (zanjir: tez Claude → Claude → OpenAI → Gemini) so'rovni tuzilgan niyatga aylantiradi
 *   2) assessResults   — har natijani moslik / narx / sahifa turi / aksessuar bo'yicha baholaydi, ishonchsizini tashlaydi
 *   3) enrichImages    — rasmi yo'q natijalarga do'kon sahifasidagi og:image
 *   4) writeAnalysis   — faqat berilgan haqiqiy ma'lumotlardan qisqa xulosa (o'ylab topmaydi)
 */
import type { SerpProductItem } from './serpapi';
import { llmComplete, llmCompleteJson } from './llm';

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

function isListingPage(item: SerpProductItem): boolean {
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
  if (LISTING_URL_RE.test(link)) return true;
  return LISTING_TITLE_RE.test(normText(item.title));
}

const STOP = new Set(
  "uchun va bilan arzon eng yaxshi kerak sotib olmoqchiman olmoqchiman olish olaman menga bir yangi sifatli qanday qaysi narxi narx narxlari toshkent toshkentda uyga yetkazib bering kerakli".split(' ')
);
const BRANDS =
  /\b(samsung|apple|iphone|macbook|xiaomi|redmi|poco|honor|huawei|realme|oppo|vivo|tecno|infinix|lenovo|asus|acer|hp|dell|msi|lg|artel|shivaki|hofmann|ziffler|midea|haier|hisense|gree|beko|bosch|indesit|sony|philips|tefal|braun|dyson|premier|avalon|roison|vitek|polaris|redmond|immer|goodwell)\b/;

export function ruleIntent(raw: string): SearchIntent {
  const n = normText(raw);
  const words = n.split(' ').filter((w) => w.length >= 2 && !STOP.has(w));
  const brand = (n.match(BRANDS) || [])[1] || null;
  const wantsAccessory = ACCESSORY_RE.test(n) || /\b(laminat|plenka|chexol|g'ilof|qopqoq)\b/.test(n);
  return {
    product: words.join(' ') || n,
    brand,
    model: null,
    queries: [raw.trim()],
    requiredTerms: words.slice(0, 3).map((w) => [w]),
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
The user writes in Uzbek (Latin or Cyrillic) or Russian, often vaguely ("telefon sotib olmoqchiman").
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
 "refinements": 3-4 short Uzbek chips to narrow the search (memory, size, budget, brand),
 "confidence": 0..1 how sure you are what the user wants
}`;

export async function analyzeIntent(raw: string): Promise<SearchIntent> {
  const key = normText(raw);
  const hit = intentCache.get(key);
  if (hit && Date.now() - hit.at < INTENT_TTL) return hit.v;
  const fallback = ruleIntent(raw);
  const r = await llmCompleteJson<any>({
    temperature: 0,
    maxTokens: 400,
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
  const v: SearchIntent = {
    product: String(d.product || fallback.product).slice(0, 80),
    brand: d.brand ? String(d.brand).slice(0, 40) : fallback.brand,
    model: d.model ? String(d.model).slice(0, 60) : null,
    queries: strArr(d.queries, 3).length ? strArr(d.queries, 3) : fallback.queries,
    requiredTerms: groups.length ? groups : fallback.requiredTerms,
    excludeTerms: strArr(d.exclude_terms, 15).map((x) => x.toLowerCase()),
    wantsAccessory: Boolean(d.wants_accessory) || fallback.wantsAccessory,
    priceMin,
    priceMax,
    categoryKey: d.category_key ? String(d.category_key) : null,
    refinements: strArr(d.refinements, 4),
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
  return Array.from(out).slice(0, 3);
}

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

export function assessResults(items: SerpProductItem[], intent: SearchIntent, rawQuery = ''): { items: AssessedItem[]; stats: AssessmentStats } {
  const dropped: Record<string, number> = {};
  const drop = (why: string) => { dropped[why] = (dropped[why] || 0) + 1; };
  const exclude = intent.excludeTerms.map(normText).filter(Boolean);
  const brandTerms = brandGroup(intent); // foydalanuvchi brend aytgan bo'lsa — qat'iy, yengillashtirilmaydi
  const accTerms = accessoryGroup(rawQuery || intent.queries[0] || '', intent); // aksessuar so'ralsa — qat'iy

  // A. Tuzilmaviy tekshiruvlar
  const stage1: Array<{ item: SerpProductItem; rel: number }> = [];
  const seen = new Set<string>();
  for (const item of items) {
    const price = Number(item.priceNumber) || 0;
    const tN = normText(item.title);
    const tC = compact(tN);
    const dedupe = `${compact(tN).slice(0, 60)}|${normText(item.source)}|${price}`;
    if (seen.has(dedupe)) { drop('takror'); continue; }
    seen.add(dedupe);
    if (!item.title || price < 1000 || price > 5e9) { drop('narx_yaroqsiz'); continue; }
    if (isListingPage(item)) { drop('mahsulot_emas_sahifa'); continue; }
    if (!intent.wantsAccessory && (ACCESSORY_RE.test(tN) || exclude.some((e) => e.length >= 3 && tN.includes(e)))) {
      drop('aksessuar'); continue;
    }
    if (brandTerms && !brandTerms.some((term) => termMatches(tN, tC, term))) { drop('brend_mos_emas'); continue; }
    if (accTerms && !accTerms.some((term) => termMatches(tN, tC, term))) { drop('aksessuar_turi_mos_emas'); continue; }
    const groups = intent.requiredTerms;
    const matched = groups.filter((g) => g.some((term) => termMatches(tN, tC, term))).length;
    const rel = groups.length ? matched / groups.length : 1;
    stage1.push({ item, rel });
  }

  // A2. O'lcham: so'rovda aniq o'lcham aytilgan bo'lsa ("50 dyuym", "7 kg") — sarlavhada aynan shu son bo'lishi shart.
  // Hech biri mos kelmasa filtr qo'llanmaydi (bo'sh ekran o'rniga yaqin takliflar ko'rinadi).
  const sizes = requestedSizes(rawQuery);
  if (sizes.length && !intent.wantsAccessory) {
    const fits = stage1.filter((x) => { const t = normText(x.item.title); return sizes.every((n) => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(t)); });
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
    const inRange = stage3.filter((x) => (x.item.priceNumber as number) >= lo && (x.item.priceNumber as number) <= hi);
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
    return { ...item, relevance: rel, confidence: Math.round(Math.min(1, confidence) * 100) / 100 };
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
