/**
 * Bozor bazasi (katalog): brendlar, modellar va do'konlardagi narxlar.
 * To'ldiradi: catalog-collector (Claude web qidiruvi + do'kon parserlari). Ishlatadi: qidiruv (qo'shimcha takliflar,
 * aniqlashtirish variantlari). Jadval sxemasi: db/migrations/004_catalog.sql
 */
import { query, tx } from './db';
import { normText } from './search-quality';
import { getMarketCategory, detectMarketCategory, MARKET_CATEGORIES, type MarketCategory } from './specialties';
import type { SerpProductItem } from './serpapi';
import { parseQueryType } from './appliances';
import { storePagesOf } from './store-pages';
import { badOfferLink } from './offer-link';
import { filterBrand, OTHER_BRAND } from '@/components/product/brand';
import { runInTurns, sharedResult } from './chunked';

/** Bazadagi narx shu muddatdan eski bo'lsa qidiruvda ko'rsatilmaydi */
export const CATALOG_FRESH_DAYS = 21;

export const normKey = (s: string) => normText(s).replace(/\s+/g, '');
const fmtSom = (n: number) => `${Math.round(n).toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`;

export interface CatalogModelInput {
  categoryKey: string;
  brand: string;
  model: string;
  title?: string;
  specs?: Record<string, string>;
  source?: string;
}

export interface CatalogOfferInput {
  modelId?: number | null;
  categoryKey: string;
  brand?: string;
  title: string;
  store: string;
  price: number;
  url?: string;
  image?: string;
  provider?: string;
  aiFound?: boolean;
}

// ---------------------------------------------------------------- modellar va takliflar
export async function upsertModel(m: CatalogModelInput): Promise<number | null> {
  const brandNorm = normKey(m.brand);
  const modelNorm = normKey(m.model);
  if (!brandNorm || modelNorm.length < 2) return null;
  const rows = await query(
    `INSERT INTO catalog_models (category_key,brand,model,brand_norm,model_norm,title,specs,source)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)
     ON CONFLICT (category_key, brand_norm, model_norm) DO UPDATE SET
       title = CASE WHEN EXCLUDED.title <> '' THEN EXCLUDED.title ELSE catalog_models.title END,
       specs = catalog_models.specs || EXCLUDED.specs,
       updated_at = now()
     RETURNING id`,
    [m.categoryKey, m.brand.trim().slice(0, 40), m.model.trim().slice(0, 80), brandNorm, modelNorm,
     String(m.title || '').trim().slice(0, 200), JSON.stringify(m.specs || {}), m.source || 'ai']
  );
  return rows[0] ? Number(rows[0].id) : null;
}

function offerSearchText(o: CatalogOfferInput, cat: MarketCategory | undefined): string {
  // Sarlavha + brend + toifa nomi va kalit so'zlari: "muzlatgich" deb qidirilganda ruscha sarlavhali taklif ham topiladi
  return normText([o.title, o.brand || '', cat?.label || '', ...(cat?.keywords || [])].join(' ')).slice(0, 900);
}

/** Takliflarni yozadi (bir xil do'kon+manzil qayta kelsa narx va vaqt yangilanadi). Yozilganlar soni qaytadi. */
export async function upsertOffers(list: CatalogOfferInput[]): Promise<number> {
  const byKey = new Map<string, CatalogOfferInput & { urlKey: string }>();
  for (const o of list) {
    const title = String(o.title || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const store = String(o.store || '').trim().slice(0, 60);
    const price = Math.round(Number(o.price));
    if (title.length < 4 || !store || !Number.isFinite(price) || price < 10_000 || price > 2_000_000_000) continue;
    const url = /^https?:\/\//.test(String(o.url || '')) ? String(o.url).slice(0, 1000) : '';
    if (badOfferLink({ url, title, aiFound: Boolean(o.aiFound) })) continue; // turkum sahifasi yoki boshqa mahsulot
    const urlKey = `${store.toLowerCase()}|${url ? url.replace(/[?#].*$/, '').toLowerCase() : `t:${normKey(title).slice(0, 120)}`}`;
    const prev = byKey.get(urlKey);
    if (!prev || price < prev.price) byKey.set(urlKey, { ...o, title, store, price, url, urlKey });
  }
  const rows = Array.from(byKey.values());
  if (rows.length === 0) return 0;
  const cats = new Map(rows.map((r) => [r.categoryKey, getMarketCategory(r.categoryKey)] as const));
  await query(
    `INSERT INTO catalog_offers (model_id,category_key,brand,title,store,price,url,image,provider,ai_found,url_key,search_text)
     SELECT * FROM unnest($1::bigint[],$2::text[],$3::text[],$4::text[],$5::text[],$6::bigint[],$7::text[],$8::text[],$9::text[],$10::boolean[],$11::text[],$12::text[])
     ON CONFLICT (url_key) DO UPDATE SET
       price = EXCLUDED.price,
       title = EXCLUDED.title,
       last_seen = now(),
       model_id = COALESCE(EXCLUDED.model_id, catalog_offers.model_id),
       brand = CASE WHEN EXCLUDED.brand <> '' THEN EXCLUDED.brand ELSE catalog_offers.brand END,
       image = CASE WHEN EXCLUDED.image <> '' THEN EXCLUDED.image ELSE catalog_offers.image END,
       -- do'kon sahifasidan o'qilgan narx AI ko'rgan narxdan ishonchliroq
       ai_found = catalog_offers.ai_found AND EXCLUDED.ai_found,
       provider = CASE WHEN EXCLUDED.ai_found THEN catalog_offers.provider ELSE EXCLUDED.provider END,
       search_text = EXCLUDED.search_text`,
    [
      rows.map((r) => r.modelId ?? null), rows.map((r) => r.categoryKey), rows.map((r) => String(r.brand || '').slice(0, 40)),
      rows.map((r) => r.title), rows.map((r) => r.store), rows.map((r) => r.price), rows.map((r) => r.url || ''),
      rows.map((r) => (/^https:\/\//.test(String(r.image || '')) ? String(r.image).slice(0, 1000) : '')),
      rows.map((r) => String(r.provider || '').slice(0, 30)), rows.map((r) => Boolean(r.aiFound)), rows.map((r) => r.urlKey),
      rows.map((r) => offerSearchText(r, cats.get(r.categoryKey))),
    ]
  );
  return rows.length;
}

/** Bazadagi noto'g'ri havolali takliflar (o'chirilmaydi): narx chegaralari va sonlar ularsiz hisoblanadi */
const badOffers = sharedResult(async (): Promise<number[]> => {
  const rows = await query(`SELECT id,title,url FROM catalog_offers WHERE ai_found AND url <> ''`);
  return runInTurns((function* () {
    const ids: number[] = [];
    for (const r of rows as any[]) { yield; if (badOfferLink({ url: r.url, title: r.title, aiFound: true })) ids.push(Number(r.id)); }
    return ids;
  })());
}, 30 * 60e3);
const badOfferIds = (): Promise<number[]> => badOffers.get(true);

export async function refreshModelStats(modelIds: number[]): Promise<void> {
  const ids = Array.from(new Set(modelIds.filter(Boolean)));
  if (!ids.length) return;
  await query(
    `UPDATE catalog_models m SET
       offers_count = s.n, price_min = s.lo, price_max = s.hi, updated_at = now()
     FROM (SELECT model_id, count(*)::int AS n, min(price) AS lo, max(price) AS hi
             FROM catalog_offers WHERE model_id = ANY($1::bigint[]) AND id <> ALL($2::bigint[]) GROUP BY model_id) s
     WHERE m.id = s.model_id`,
    [ids, await badOfferIds()]
  );
}

// ---------------------------------------------------------------- qidiruv
const STOP = new Set(
  "uchun va bilan arzon eng yaxshi kerak sotib olmoqchiman olmoqchiman olish olaman menga bir yangi sifatli qanday qaysi narxi narx narxlari toshkent toshkentda uyga yetkazib bering kerakli dlya kupit cena nedorogo".split(' ')
);

function stem(w: string): string {
  if (w.length > 6 && /(larni|larga|lardan|lari)$/.test(w)) return w.replace(/(larni|larga|lardan|lari)$/, '');
  if (w.length > 5 && /lar$/.test(w)) return w.slice(0, -3);
  if (w.length > 6 && /(ning|dagi)$/.test(w)) return w.replace(/(ning|dagi)$/, '');
  return w;
}

/** So'rovni bazadagi search_text bilan solishtiriladigan so'zlarga ajratadi */
export function catalogTokens(raw: string): string[] {
  const out: string[] = [];
  for (const w of normText(raw).split(' ')) {
    if (!w || STOP.has(w)) continue;
    // o'lchov so'zlari sarlavhalarda turlicha yoziladi (55", 55 dyuym) — son qoladi, so'z tashlanadi
    if (/^(dyuym\w*|duym\w*|inch\w*|dyuymli|kg|litr\w*|gb|tb)$/.test(w)) continue;
    const t = stem(w);
    if (t.length >= 2 && !out.includes(t)) out.push(t);
  }
  return out.slice(0, 7);
}

const like = (t: string) => `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Baza qatori → natijalar ro'yxatidagi taklif */
export function rowToItem(r: any, region?: string): SerpProductItem {
  const seen = r.last_seen instanceof Date ? r.last_seen : new Date(r.last_seen);
  const day = `${String(seen.getDate()).padStart(2, '0')}.${String(seen.getMonth() + 1).padStart(2, '0')}`;
  const price = Number(r.price);
  return {
    id: `cat-${r.id}`,
    title: r.title,
    price: fmtSom(price),
    priceNumber: price,
    source: r.store,
    storeBadge: r.ai_found ? 'AI topdi · narxni do‘konda tekshiring' : `Narx ${day} holatiga`,
    link: r.url,
    directUrl: r.url,
    thumbnail: r.image || '',
    images: r.image ? [r.image] : [],
    snippet: `${r.store}: bozor bazasidagi narx (${day}).`,
    region,
    brand: r.brand || undefined,
    keySpecs: [],
    badges: [],
    collectedAt: seen.toISOString(),
    // AI ko'rgan manzillar sahifa turi bo'yicha tekshiriladi; do'kon kartochkasidan kelgani — mahsulot sahifasi
    provider: r.ai_found ? 'claude-web' : 'catalog',
  } as SerpProductItem;
}

/** Tur nomi bazadagi toifadan farq qiladiganlar */
const CATEGORIES_OF: Record<string, string[]> = { hob: ['electric_stove', 'gas_stove'], stove: ['gas_stove', 'electric_stove'], vacuum: ['vacuum', 'robot_vacuum'] };

/**
 * So'rov bo'yicha bazadagi yangi takliflar. Barcha so'zlar taklif matnida (sarlavha + brend + toifa kalitlari) bo'lishi shart.
 * Faqat manzili bor takliflar qaytadi (xaridor do'kon sahifasiga o'ta olishi kerak).
 */
export async function searchCatalogOffers(raw: string, opts: { limit?: number; region?: string } = {}): Promise<SerpProductItem[]> {
  const tokens = catalogTokens(raw);
  if (tokens.length === 0) return [];
  const limit = Math.min(600, opts.limit ?? 80);
  // Texnika turi aniq bo'lsa toifasi bo'yicha ham topiladi: "suv isitish qozoni" deb so'ralganda sarlavhada bu so'zlar bo'lmasligi mumkin
  const asked = parseQueryType(raw);
  const cats = asked.type?.household && !asked.accessory ? CATEGORIES_OF[asked.type.key] || [asked.type.key] : [];
  const rows = await query(
    `SELECT id,title,store,price,url,image,brand,ai_found,last_seen
       FROM catalog_offers
      WHERE (search_text LIKE ALL($1::text[]) OR (category_key = ANY($4::text[]) AND search_text LIKE ALL($5::text[])))
        AND url <> '' AND url !~* '^https?://([^/]+\\.)?zoodmall\\.'
        AND last_seen > now() - make_interval(days => $2::int)
      ORDER BY ai_found, price
      LIMIT $3`,
    [tokens.map(like), CATALOG_FRESH_DAYS, limit * 2, cats, catalogTokens(asked.rest.join(' ')).map(like)]
  );
  return rows.filter((r: any) => !badOfferLink({ url: r.url, title: r.title, aiFound: r.ai_found })).slice(0, limit).map((r: any) => rowToItem(r, opts.region));
}

export interface ClarifyGroup {
  id: 'brand' | 'size' | 'budget' | 'type' | 'kind';
  label: string;
  options: Array<{ label: string; query: string }>;
}
export interface ClarifyData {
  question: string;
  /** masalan: "Bazada 214 ta taklif · 17 brend · 2,1–48 mln so‘m" */
  market: string | null;
  groups: ClarifyGroup[];
}

/** Toifaga xos o'lcham/tur variantlari (so'rovga qo'shiladigan matn bilan) */
const SIZE_OPTIONS: Record<string, { label: string; options: Array<[string, string]> }> = {
  tv: { label: 'Ekran o‘lchami', options: [['32"', '32'], ['43"', '43'], ['50"', '50'], ['55"', '55'], ['65"', '65'], ['75"', '75']] },
  ac: { label: 'Quvvati (xona maydoni)', options: [['9 (25 m² gacha)', '9'], ['12 (35 m² gacha)', '12'], ['18 (50 m² gacha)', '18'], ['24 (70 m² gacha)', '24'], ['Inverter', 'inverter']] },
  washing: { label: 'Sig‘imi', options: [['6 kg', '6 kg'], ['7 kg', '7 kg'], ['8 kg', '8 kg'], ['9 kg', '9 kg'], ['10 kg', '10 kg']] },
  fridge: { label: 'Turi', options: [['No Frost', 'no frost'], ['Ikki kamerali', 'ikki kamerali'], ['Side-by-Side', 'side by side'], ['Mini', 'mini']] },
  smartphone: { label: 'Xotira', options: [['128 GB', '128gb'], ['256 GB', '256gb'], ['512 GB', '512gb']] },
  laptop: { label: 'Maqsad', options: [['O‘qish va ofis', 'ofis'], ['O‘yin (gaming)', 'gaming'], ['16 GB xotira', '16gb']] },
  vacuum: { label: 'Turi', options: [['Simsiz', 'simsiz'], ['Yuvuvchi', 'yuvuvchi'], ['Konteynerli', 'konteynerli']] },
  gas_stove: { label: 'Turi', options: [['4 konforkali', '4 konforka'], ['Elektr duxovkali', 'elektr duxovka'], ['Kombinatsiyalangan', 'kombinirovannaya']] },
  water_heater: { label: 'Hajmi', options: [['30 litr', '30 litr'], ['50 litr', '50 litr'], ['80 litr', '80 litr'], ['100 litr', '100 litr']] },
  microwave: { label: 'Hajmi', options: [['20 litr', '20 litr'], ['23 litr', '23 litr'], ['25 litr', '25 litr'], ['Grilli', 'gril']] },
  monitor: { label: 'O‘lchami', options: [['24"', '24'], ['27"', '27'], ['32"', '32']] },
  tablet: { label: 'Xotira', options: [['64 GB', '64gb'], ['128 GB', '128gb'], ['256 GB', '256gb']] },
};

const mln = (n: number) => {
  const v = n / 1e6;
  return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10).replace('.', ',');
};
/** Chiroyli chegaralar: 1, 1.5, 2, 3, 5, 7, 10, 15, 20, 30 ... mln */
function niceBudget(n: number): number {
  const steps = [0.3, 0.5, 0.7, 1, 1.5, 2, 3, 4, 5, 7, 10, 12, 15, 20, 25, 30, 40, 50, 70, 100];
  const v = n / 1e6;
  return (steps.find((s) => s >= v) ?? Math.ceil(v / 10) * 10) * 1e6;
}

/**
 * So'rov keng bo'lsa (faqat toifa: "televizor", "konditsioner") — brend, o'lcham va byudjet bo'yicha aniqlashtirish variantlari.
 * Brendlar va narx chegaralari bazadagi haqiqiy takliflardan olinadi; baza bo'sh bo'lsa toifaning ma'lum brendlari chiqadi.
 * So'rovda brend/o'lcham/byudjet allaqachon bo'lsa, o'sha guruh ko'rsatilmaydi.
 */
export async function buildClarification(raw: string, known: { brand?: string | null; hasSize?: boolean; hasBudget?: boolean; model?: string | null }): Promise<ClarifyData | null> {
  const cat = detectMarketCategory(raw);
  if (!cat || known.model) return null;
  const base = raw.replace(/\s+/g, ' ').trim();
  let stats: any = null;
  let brandRows: any[] = [];
  let brandNames: string[] = [];
  try {
    const bad = await badOfferIds();
    [stats] = await query(
      `SELECT count(*)::int AS n, count(DISTINCT lower(brand)) FILTER (WHERE brand <> '')::int AS brands, count(DISTINCT store)::int AS stores,
              percentile_disc(0.05) WITHIN GROUP (ORDER BY price) AS lo, percentile_disc(0.3) WITHIN GROUP (ORDER BY price) AS q1,
              percentile_disc(0.6) WITHIN GROUP (ORDER BY price) AS q2, percentile_disc(0.95) WITHIN GROUP (ORDER BY price) AS hi
         FROM catalog_offers WHERE category_key=$1 AND last_seen > now() - make_interval(days => $2::int) AND id <> ALL($3::bigint[])`,
      [cat.key, CATALOG_FRESH_DAYS, bad]
    );
    brandRows = await query(
      `SELECT brand, title FROM catalog_offers
        WHERE category_key=$1 AND last_seen > now() - make_interval(days => $2::int) AND id <> ALL($3::bigint[]) LIMIT 3000`,
      [cat.key, CATALOG_FRESH_DAYS, bad]
    );
    // Bazada brend ustuni bo'sh qolgan takliflar ham hisobga olinadi: brend nomidan aniqlanadi
    const count = new Map<string, number>();
    for (const r of brandRows) {
      const seen = filterBrand(r.title);
      const name = seen !== OTHER_BRAND ? seen : String(r.brand || '').trim();
      if (name) count.set(name, (count.get(name) || 0) + 1);
    }
    brandNames = Array.from(count.entries()).sort((a, b) => b[1] - a[1]).map(([name]) => name);
  } catch {
    /* baza hali to'ldirilmagan yoki jadval yo'q — ma'lum brendlar bilan davom etamiz */
  }
  const groups: ClarifyGroup[] = [];
  // "Suv isitish qozoni" deganda kimdir uyni isitadigan kotyolni, kimdir oddiy suv isitgichni nazarda tutadi
  if (cat.key === 'boiler' && /\bsuv\b/.test(normText(raw))) {
    groups.push({ id: 'kind', label: 'Qaysi biri', options: [{ label: 'Isitish qozoni (kotyol)', query: 'isitish qozoni' }, { label: 'Suv isitgich (boyler)', query: 'suv isitgich' }] });
  }
  if (!known.brand) {
    const brands = brandNames.length >= 3 ? brandNames : cat.brands;
    if (brands.length) groups.push({ id: 'brand', label: 'Brend', options: brands.slice(0, 12).map((b) => ({ label: b, query: `${b} ${base}` })) });
  }
  const size = SIZE_OPTIONS[cat.key];
  if (size && !known.hasSize) groups.push({ id: cat.key === 'tv' || cat.key === 'monitor' ? 'size' : 'type', label: size.label, options: size.options.map(([label, add]) => ({ label, query: `${base} ${add}` })) });
  const n = Number(stats?.n || 0);
  if (!known.hasBudget && n >= 12) {
    const cuts = Array.from(new Set([niceBudget(Number(stats.q1)), niceBudget(Number(stats.q2))])).filter((c) => c < Number(stats.hi));
    if (cuts.length) groups.push({ id: 'budget', label: 'Byudjet', options: cuts.map((c) => ({ label: `${mln(c)} mln so‘mgacha`, query: `${base} ${mln(c)} mln gacha` })) });
  }
  if (groups.length === 0) return null;
  return {
    question: `Qanday ${cat.label.toLowerCase().replace(/lar(i)?$/, '')} kerak? Aniqlashtirsangiz, mosroq takliflar chiqadi.`,
    market: n >= 12 ? `Bazada ${n} ta taklif · ${brandNames.length || stats.brands} brend · ${stats.stores} do‘kon · ${mln(Number(stats.lo))}–${mln(Number(stats.hi))} mln so‘m` : null,
    groups,
  };
}

export async function catalogStats(): Promise<{ models: number; offers: number; stores: number; brands: number; categories: number; fresh: number }> {
  const [r] = await query(
    `SELECT (SELECT count(*)::int FROM catalog_models) AS models,
            count(*)::int AS offers, count(DISTINCT store)::int AS stores,
            count(DISTINCT lower(brand)) FILTER (WHERE brand <> '')::int AS brands,
            count(DISTINCT category_key)::int AS categories,
            count(*) FILTER (WHERE last_seen > now() - interval '1 day')::int AS fresh
       FROM catalog_offers WHERE id <> ALL($1::bigint[])`,
    [await badOfferIds()]
  );
  return r as any;
}

// ---------------------------------------------------------------- yig'ish navbati
export type TaskKind = 'brands' | 'models' | 'prices' | 'sweep';
export interface CatalogTask {
  id: number;
  kind: TaskKind;
  categoryKey: string;
  brand: string;
  query: string;
  modelId: number | null;
  attempts: number;
}

export async function enqueueTasks(
  tasks: Array<{ kind: TaskKind; categoryKey: string; brand?: string; query?: string; modelId?: number | null; priority?: number }>
): Promise<number> {
  if (!tasks.length) return 0;
  const rows = await query(
    `INSERT INTO catalog_tasks (kind,category_key,brand,query,model_id,priority)
     SELECT * FROM unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::bigint[],$6::int[])
     ON CONFLICT (kind, category_key, brand, query) DO NOTHING RETURNING id`,
    [tasks.map((t) => t.kind), tasks.map((t) => t.categoryKey), tasks.map((t) => String(t.brand || '').slice(0, 40)),
     tasks.map((t) => String(t.query || '').slice(0, 160)), tasks.map((t) => t.modelId ?? null), tasks.map((t) => t.priority ?? 100)]
  );
  return rows.length;
}

/** Navbatdan bitta vazifani oladi (parallel ishchilar bir vazifani ikki marta olmaydi) */
export async function claimTask(kinds: TaskKind[]): Promise<CatalogTask | null> {
  return tx(async (c) => {
    // 10 daqiqadan beri "bajarilmoqda" turgan vazifa — ishchi uzilgan; qayta navbatga (3 urinishgacha)
    await c.query(
      `UPDATE catalog_tasks SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'pending' END
        WHERE status='running' AND started_at < now() - interval '10 minutes'`
    );
    const r = await c.query(
      `SELECT * FROM catalog_tasks WHERE status='pending' AND kind = ANY($1::text[])
        ORDER BY priority, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
      [kinds]
    );
    const t = r.rows[0];
    if (!t) return null;
    await c.query(`UPDATE catalog_tasks SET status='running', started_at=now(), attempts=attempts+1 WHERE id=$1`, [t.id]);
    return { id: Number(t.id), kind: t.kind, categoryKey: t.category_key, brand: t.brand, query: t.query, modelId: t.model_id ? Number(t.model_id) : null, attempts: t.attempts + 1 };
  });
}

export async function finishTask(id: number, ok: boolean, result: unknown, retry = false): Promise<void> {
  await query(
    `UPDATE catalog_tasks SET status = CASE WHEN $2 THEN 'done' WHEN $4 AND attempts < 3 THEN 'pending' ELSE 'failed' END,
            result=$3::jsonb, finished_at=now() WHERE id=$1`,
    [id, ok, JSON.stringify(result ?? null), retry]
  );
}

export async function taskCounts(): Promise<Record<string, Record<string, number>>> {
  const rows = await query(`SELECT kind, status, count(*)::int AS n FROM catalog_tasks GROUP BY kind, status`);
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows as any[]) (out[r.kind] ||= {})[r.status] = r.n;
  return out;
}

// ---------------------------------------------------------------- yig'ish seansi (muddat va xarajat chegarasi)
export interface CatalogRun {
  id: number;
  status: string;
  model: string;
  budgetUsd: number;
  spentUsd: number;
  inputTokens: number;
  outputTokens: number;
  webSearches: number;
  aiCalls: number;
  startedAt: string;
  deadlineAt: string;
}
const toRun = (r: any): CatalogRun => ({
  id: Number(r.id), status: r.status, model: r.model, budgetUsd: Number(r.budget_usd), spentUsd: Number(r.spent_usd),
  inputTokens: Number(r.input_tokens), outputTokens: Number(r.output_tokens), webSearches: r.web_searches, aiCalls: r.ai_calls,
  startedAt: new Date(r.started_at).toISOString(), deadlineAt: new Date(r.deadline_at).toISOString(),
});

export async function startRun(opts: { model: string; budgetUsd: number; minutes: number; note?: string }): Promise<CatalogRun> {
  await query(`UPDATE catalog_runs SET status='stopped', finished_at=now() WHERE status='running'`);
  const rows = await query(
    `INSERT INTO catalog_runs (model,budget_usd,deadline_at,note) VALUES ($1,$2, now() + make_interval(mins => $3::int), $4) RETURNING *`,
    [opts.model, opts.budgetUsd, Math.max(1, Math.round(opts.minutes)), opts.note || null]
  );
  return toRun(rows[0]);
}

export async function getRun(id?: number): Promise<CatalogRun | null> {
  const rows = id
    ? await query(`SELECT * FROM catalog_runs WHERE id=$1`, [id])
    : await query(`SELECT * FROM catalog_runs ORDER BY id DESC LIMIT 1`);
  return rows[0] ? toRun(rows[0]) : null;
}

export async function addRunUsage(id: number, u: { inputTokens: number; outputTokens: number; webSearches: number; costUsd: number }): Promise<void> {
  await query(
    `UPDATE catalog_runs SET input_tokens=input_tokens+$2, output_tokens=output_tokens+$3, web_searches=web_searches+$4,
            spent_usd=spent_usd+$5, ai_calls=ai_calls+1 WHERE id=$1`,
    [id, u.inputTokens, u.outputTokens, u.webSearches, u.costUsd]
  );
}

export async function finishRun(id: number, status: string): Promise<void> {
  await query(`UPDATE catalog_runs SET status=$2, finished_at=now() WHERE id=$1 AND status='running'`, [id, status]);
}

/** Boshlang'ich navbat: har toifa uchun brendlarni aniqlash, umumiy qidiruv va ma'lum brendlarning modellari */
export async function seedTasks(): Promise<number> {
  const tasks: Parameters<typeof enqueueTasks>[0] = [];
  MARKET_CATEGORIES.forEach((c, ci) => {
    tasks.push({ kind: 'brands', categoryKey: c.key, priority: 10 + ci });
    tasks.push({ kind: 'sweep', categoryKey: c.key, query: c.query, priority: 10 + ci });
    for (const page of storePagesOf(c.key)) tasks.push({ kind: 'sweep', categoryKey: c.key, query: `sahifa:${page}`, priority: 5 });
    // Avval barcha toifalarning 1-brendi, keyin 2-brendi ... — byudjet erta tugasa ham baza keng qamrovli bo'ladi
    c.brands.forEach((b, bi) => {
      tasks.push({ kind: 'models', categoryKey: c.key, brand: b, priority: 100 + bi * 100 + ci });
      // Do'konlarning o'z qidiruvi: AI sarflamaydi, shuning uchun har brend + toifa alohida so'raladi
      tasks.push({ kind: 'sweep', categoryKey: c.key, brand: b, query: `${b} ${c.query}`, priority: 40 + bi });
    });
  });
  return enqueueTasks(tasks);
}
