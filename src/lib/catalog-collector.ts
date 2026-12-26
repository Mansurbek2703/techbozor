/**
 * Bozor bazasini yig'uvchi. Bitta chaqiruv = navbatdagi bitta vazifa:
 *   brands — Claude web qidiruvi: toifada O'zbekiston do'konlarida qaysi brendlar sotiladi
 *   models — Claude web qidiruvi: brendning shu toifadagi modellari, xususiyatlari va do'konlardagi narxlari
 *   prices — do'kon parserlari (Olcha, Asaxiy, Glotr, Alif, MaxProfit): aniq model bo'yicha haqiqiy takliflar (AI sarfisiz)
 *   sweep  — do'kon parserlari: toifa (yoki brend + toifa) bo'yicha umumiy takliflar
 * Xarajat har AI chaqiruvidan keyin seansga yoziladi; byudjet yoki muddat tugasa AI vazifalari to'xtaydi.
 */
import { filterBrand, OTHER_BRAND } from '@/components/product/brand';
import Anthropic from '@anthropic-ai/sdk';
import {
  claimTask, finishTask, enqueueTasks, upsertModel, upsertOffers, refreshModelStats, addRunUsage, getRun, normKey,
  type CatalogTask, type CatalogOfferInput, type TaskKind,
} from './catalog';
import { getMarketCategory, MARKET_CATEGORIES, type MarketCategory } from './specialties';
import { parseJsonLoose } from './llm';
import { normText, ruleIntent, assessResults } from './search-quality';
import { searchLocalProducts, ALLOWED_ECOMMERCE_STORES, type SerpProductItem } from './serpapi';
import { pageQuery, readStorePage } from './store-pages';
import { UZ_STORE_DOMAINS } from './uz-market';
import { getAnthropicModel } from './anthropic';

/** 1 mln token narxi (USD): [kirish, chiqish]. Noma'lum model uchun Opus narxi olinadi (xarajat kam ko'rsatilmasin). */
const PRICES: Record<string, [number, number]> = {
  'claude-fable-5-2': [8, 40],
  'claude-opus-5-6': [4, 20],
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-6': [2, 10],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
};
/** Web qidiruv: 1000 ta so'rov uchun 10 USD */
const WEB_SEARCH_USD = 0.01;

/** AI web qidiruvi faqat shu do'konlarda ishlaydi (maishiy texnika va elektronika sotadiganlar) */
const COLLECT_DOMAINS = [
  'texnomart.uz', 'mediapark.uz', 'uzum.uz', 'olcha.uz', 'asaxiy.uz', 'idea.uz', 'elmakon.uz', 'ishonch.uz', 'goodzone.uz',
  'alifshop.uz', 'beemarket.uz', 'market.yandex.uz', 'radius.uz', 'creditasia.uz', 'maxcom.uz', 'macbro.uz', 'glotr.uz',
  'artel.uz', 'shivaki.uz',
];
const EXTRA_STORE_NAMES: Record<string, string> = {
  'market.beeline.uz': 'BeeMarket', 'maxcom.uz': 'Maxcom', 'shivaki.uz': 'Shivaki', 'allgood.uz': 'Allgood', 'openshop.uz': 'OpenShop',
};

function storeForUrl(url: string): { name: string; href: string } | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    const h = u.hostname.toLowerCase().replace(/^www\./, '');
    const domain = [...COLLECT_DOMAINS, ...UZ_STORE_DOMAINS].find((d) => h === d || h.endsWith(`.${d}`));
    if (!domain) return null;
    const name = ALLOWED_ECOMMERCE_STORES[domain]?.name || EXTRA_STORE_NAMES[domain] || domain.replace(/\.uz$/, '');
    return { name, href: u.toString() };
  } catch {
    return null;
  }
}

const ALL_BRANDS: string[] = Array.from(new Set(MARKET_CATEGORIES.flatMap((c) => c.brands))).sort((a, b) => b.length - a.length);

let client: Anthropic | null = null;
function getClient(): Anthropic {
  const key = (process.env.ANTHROPIC_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!key) throw new Error('ANTHROPIC_API_KEY sozlanmagan');
  // Navbat o'zi qayta urinadi (3 marta), shuning uchun SDK darajasida 1 ta qayta urinish kifoya
  if (!client) client = new Anthropic({ apiKey: key, maxRetries: 1 });
  return client;
}

interface AiUsage { inputTokens: number; outputTokens: number; webSearches: number; costUsd: number }

/** Web qidiruvli bitta Claude chaqiruvi: JSON javob va sarf (token, qidiruvlar, USD) */
async function askClaude(opts: { model: string; system: string; user: string; maxSearches: number; maxTokens: number }): Promise<{ data: any; usage: AiUsage }> {
  const usage: AiUsage = { inputTokens: 0, outputTokens: 0, webSearches: 0, costUsd: 0 };
  const [pin, pout] = PRICES[opts.model] || PRICES['claude-opus-5-6'];
  const isHaiku = opts.model.includes('haiku');
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: 'user', content: opts.user }];
  let text = '';
  // Server vositasi uzoq ishlasa javob "pause_turn" bilan qaytadi — o'sha joydan davom ettiriladi
  for (let round = 0; round < 4; round++) {
    const res = (await getClient().beta.messages.create(
      {
        model: opts.model,
        max_tokens: opts.maxTokens,
        // Rad etilgan so'rov zaxira modelda qayta bajariladi (yengil model bu parametrni qabul qilmaydi)
        ...(isHaiku ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
        output_config: { effort: 'low' },
        system: `${opts.system}\n\nReturn ONLY a valid JSON object, no prose, no markdown fences.`,
        tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: opts.maxSearches, allowed_domains: COLLECT_DOMAINS }],
        messages,
      } as any,
      { timeout: 170_000 }
    )) as Anthropic.Beta.Messages.BetaMessage;
    const u: any = res.usage || {};
    const inTok = Number(u.input_tokens || 0);
    const cacheWrite = Number(u.cache_creation_input_tokens || 0);
    const cacheRead = Number(u.cache_read_input_tokens || 0);
    const outTok = Number(u.output_tokens || 0);
    const searches = Number(u.server_tool_use?.web_search_requests || 0);
    usage.inputTokens += inTok + cacheWrite + cacheRead;
    usage.outputTokens += outTok;
    usage.webSearches += searches;
    usage.costUsd += ((inTok + cacheWrite * 1.25 + cacheRead * 0.1) * pin + outTok * pout) / 1e6 + searches * WEB_SEARCH_USD;
    if (res.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: res.content as any });
      continue;
    }
    if (res.stop_reason !== 'refusal') {
      text = res.content.filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text').map((b) => b.text).join('\n').trim();
    }
    break;
  }
  return { data: text ? parseJsonLoose(text) : null, usage };
}

const BRANDS_SYSTEM = `You research the home-appliance and electronics retail market of Uzbekistan for a price-comparison service.
Use web_search on the allowed Uzbekistan store sites to see which brands are actually on sale in the given product category right now.
Return JSON: {"brands": ["Brand1", "Brand2", ...]} — up to 16 brands, the most widely stocked first. Use the brand's usual Latin spelling. Only brands you saw in store listings or search results; do not invent.`;

const MODELS_SYSTEM = `You research the retail market of Uzbekistan for a price-comparison service. Task: for ONE brand in ONE product category, find the models currently on sale in Uzbekistan online stores and their prices in Uzbek so'm (UZS).
How to work:
1. Use web_search several times on different allowed stores (e.g. "site:texnomart.uz <brand> <category>", then mediapark.uz, uzum.uz, olcha.uz, asaxiy.uz, idea.uz, elmakon.uz, ishonch.uz). Search in Russian and Uzbek wording.
2. Cover the range from the cheapest to the most expensive models, different sizes/capacities. Up to 14 distinct models.
3. "model" is the manufacturer's model code or name exactly as stores write it (e.g. "UE55DU7100UXCE", "HD-455RWENE", "Galaxy A55 8/256"). Without the brand and without the product-type word.
4. "specs": 2-5 short key facts seen on the pages, keys in Uzbek Latin (e.g. {"Diagonal":"55\\"","Ekran":"4K UHD","Smart TV":"Tizen"} or {"Hajmi":"310 l","Turi":"No Frost"}).
5. "offers": every store price you actually saw for that model: the cash price as an integer in so'm (not the monthly installment) and the URL of that product's own page. If only a catalog/search page shows the price, give that URL and add "listing": true.
Never guess or estimate a price. If a model has no visible price, leave "offers" empty — the model is still useful. Skip accessories, spare parts and remote controls.
Return JSON: {"models":[{"model":"","title":"full product title","specs":{},"offers":[{"url":"","price":0,"listing":false}]}]}`;

function clean(v: unknown, max: number): string {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

async function doBrands(task: CatalogTask, cat: MarketCategory, model: string) {
  const { data, usage } = await askClaude({
    model,
    system: BRANDS_SYSTEM,
    user: `Product category: ${cat.label} (search word: "${cat.query}").\nAlready known brands (confirm and extend): ${cat.brands.join(', ') || 'none'}.`,
    maxSearches: 3,
    maxTokens: 1500,
  });
  const known = new Set(cat.brands.map(normKey));
  const found: string[] = [];
  for (const raw of Array.isArray(data?.brands) ? data.brands : []) {
    const b = clean(raw, 30);
    // Brend nomi: harfdan boshlanadi, 2-30 belgi, toifa so'zi emas
    if (!/^[A-Za-z][A-Za-z0-9 .&'-]{1,29}$/.test(b) || known.has(normKey(b)) || found.some((f) => normKey(f) === normKey(b))) continue;
    found.push(b);
    if (found.length >= 12) break;
  }
  const ci = Math.max(0, MARKET_CATEGORIES.findIndex((c) => c.key === cat.key));
  const added = await enqueueTasks([
    // Yangi topilgan brendlar ma'lum brendlardan keyin navbatga qo'yiladi
    ...found.map((b, i) => ({ kind: 'models' as TaskKind, categoryKey: cat.key, brand: b, priority: 100 + (cat.brands.length + i) * 100 + ci })),
    // Har bir brend bo'yicha do'kon parserlari ham umumiy qidiradi (bepul)
    ...[...cat.brands, ...found].map((b) => ({ kind: 'sweep' as TaskKind, categoryKey: cat.key, brand: b, query: `${b} ${cat.query}`, priority: 60 })),
  ]);
  return { usage, result: { brands: found, enqueued: added } };
}

/** Bitta brend + toifa bo'yicha Claude tadqiqoti (bazaga yozmaydi) — sinov va xarajatni o'lchash uchun ham ishlatiladi */
export async function researchModels(cat: MarketCategory, brand: string, model: string) {
  return askClaude({
    model,
    system: MODELS_SYSTEM,
    user: `Brand: ${brand}\nProduct category: ${cat.label} (store search word: "${cat.query}")`,
    maxSearches: 6,
    maxTokens: 9000,
  });
}

async function doModels(task: CatalogTask, cat: MarketCategory, model: string) {
  const { data, usage } = await researchModels(cat, task.brand, model);
  const brandN = normText(task.brand);
  let models = 0;
  let offersSaved = 0;
  const modelIds: number[] = [];
  const priceTasks: Parameters<typeof enqueueTasks>[0] = [];
  const seen = new Set<string>();
  for (const m of Array.isArray(data?.models) ? data.models.slice(0, 16) : []) {
    // Model nomidan brend va toifa so'zi olib tashlanadi: "Samsung UE55DU7100" -> "UE55DU7100"
    let name = clean(m?.model, 80);
    if (normText(name).startsWith(`${brandN} `)) name = name.slice(task.brand.length).trim();
    const key = normKey(name);
    if (key.length < 3 || key === normKey(task.brand) || seen.has(key)) continue;
    seen.add(key);
    const specs: Record<string, string> = {};
    if (m?.specs && typeof m.specs === 'object') {
      for (const [k, v] of Object.entries(m.specs).slice(0, 6)) {
        const kk = clean(k, 30);
        const vv = clean(v, 60);
        if (kk && vv) specs[kk] = vv;
      }
    }
    const title = clean(m?.title, 200) || `${task.brand} ${name}`;
    const id = await upsertModel({ categoryKey: cat.key, brand: task.brand, model: name, title, specs, source: 'ai' });
    if (!id) continue;
    models++;
    modelIds.push(id);
    const rawOffers: any[] = Array.isArray(m?.offers) ? m.offers.slice(0, 12) : [];
    const offers: CatalogOfferInput[] = [];
    for (const o of rawOffers) {
      const store = storeForUrl(clean(o?.url, 1000));
      const price = Math.round(Number(String(o?.price ?? '').replace(/[^\d.]/g, '')));
      if (!store || !Number.isFinite(price) || price < 10_000) continue;
      offers.push({ modelId: id, categoryKey: cat.key, brand: task.brand, title, store: store.name, price, url: store.href, provider: 'claude-web', aiFound: true });
    }
    offersSaved += await upsertOffers(offers);
    priceTasks.push({ kind: 'prices', categoryKey: cat.key, brand: task.brand, query: `${task.brand} ${name}`, modelId: id, priority: 50 });
  }
  await refreshModelStats(modelIds);
  await enqueueTasks(priceTasks);
  // Model bo'sh javob qaytargan bo'lsa (ba'zan qidiruvdan keyin hech narsa yozmaydi) — vazifa yana bir marta uriniladi
  return { usage, result: { models, offers: offersSaved }, retry: models === 0 && task.attempts < 2 };
}

/** Do'kon parserlaridan kelgan natijalarni tekshirib (aksessuar, katalog sahifasi, g'alati narx) bazaga yozadi */
async function saveStoreItems(items: SerpProductItem[], cat: MarketCategory, opts: { brand?: string; modelId?: number | null; mustContain?: string; query: string }): Promise<number> {
  let list = items.filter((i) => Number(i.priceNumber) > 0 && (i.directUrl || i.link));
  if (opts.mustContain) {
    // Aniq model: sarlavhada model kodi bo'shliqsiz ko'rinishda bo'lishi shart ("UE 55 DU7100" ham mos)
    const need = normKey(opts.mustContain);
    list = list.filter((i) => normKey(i.title).includes(need));
  }
  if (list.length === 0) return 0;
  const intent = ruleIntent(opts.query);
  // Model bo'yicha allaqachon qat'iy saralandi; umumiy qidiruvda toifa kalit so'zlaridan biri sarlavhada bo'lishi kerak
  intent.requiredTerms = opts.mustContain ? [] : [cat.keywords];
  intent.brand = opts.brand || null;
  const kept = assessResults(list, intent, opts.query).items;
  // Brend ko'rsatilmagan umumiy qidiruvda brend sarlavhadan aniqlanadi (ma'lum brendlar ro'yxati bo'yicha)
  const brandOf = (title: string) => {
    if (opts.brand) return opts.brand;
    const t = ` ${normText(title)} `;
    const known = ALL_BRANDS.find((b) => t.includes(` ${normText(b)} `)) || filterBrand(title);
    return known === OTHER_BRAND ? '' : known;
  };
  return upsertOffers(
    kept.map((i) => ({
      modelId: opts.modelId ?? null,
      categoryKey: cat.key,
      brand: brandOf(i.title),
      title: i.title,
      store: i.source,
      price: Number(i.priceNumber),
      url: i.directUrl || i.link,
      image: i.thumbnail,
      provider: String((i as any).provider || 'store'),
      aiFound: false,
    }))
  );
}

async function doPrices(task: CatalogTask, cat: MarketCategory) {
  const modelName = task.query.slice(task.brand.length).trim();
  const items = await searchLocalProducts(task.query, undefined, 'Toshkent', [], { webFallback: false });
  const saved = await saveStoreItems(items, cat, { brand: task.brand, modelId: task.modelId, mustContain: modelName, query: task.query });
  if (task.modelId) await refreshModelStats([task.modelId]);
  return { result: { found: items.length, saved } };
}

async function doSweep(task: CatalogTask, cat: MarketCategory) {
  // "sahifa:texnomart:duhovki" — do'konning toifa sahifasi
  if (task.query.startsWith('sahifa:')) {
    const page = task.query.slice(7);
    const items = await readStorePage(page);
    const saved = await saveStoreItems(items, cat, { query: pageQuery(page, cat.query) });
    return { result: { found: items.length, saved } };
  }
  const items = await searchLocalProducts(task.query, undefined, 'Toshkent', [], { webFallback: false });
  const saved = await saveStoreItems(items, cat, { brand: task.brand || undefined, query: task.query });
  return { result: { found: items.length, saved } };
}

export type StepOutcome =
  | { state: 'done'; kind: TaskKind; task: string; result: unknown; costUsd: number }
  | { state: 'idle' }
  | { state: 'stopped'; reason: 'budget' | 'deadline' | 'no_run' };

/**
 * Navbatdan bitta vazifani bajaradi. lane 'ai' — Claude vazifalari (byudjet va muddat tekshiriladi),
 * lane 'stores' — do'kon parserlari (faqat muddat tekshiriladi, AI sarfi yo'q).
 */
export async function collectStep(runId: number, lane: 'ai' | 'stores'): Promise<StepOutcome> {
  const run = await getRun(runId);
  if (!run || run.status !== 'running') return { state: 'stopped', reason: 'no_run' };
  if (Date.now() > new Date(run.deadlineAt).getTime()) return { state: 'stopped', reason: 'deadline' };
  if (lane === 'ai' && run.spentUsd >= run.budgetUsd) return { state: 'stopped', reason: 'budget' };

  const task = await claimTask(lane === 'ai' ? ['models', 'brands'] : ['prices', 'sweep']);
  if (!task) return { state: 'idle' };
  const cat = getMarketCategory(task.categoryKey);
  const label = `${task.kind}:${task.categoryKey}${task.brand ? `:${task.brand}` : ''}`;
  if (!cat) {
    await finishTask(task.id, false, { error: 'unknown category' });
    return { state: 'done', kind: task.kind, task: label, result: { error: 'unknown category' }, costUsd: 0 };
  }
  try {
    const model = run.model || getAnthropicModel();
    let out: { result: unknown; usage?: AiUsage; retry?: boolean };
    if (task.kind === 'brands') out = await doBrands(task, cat, model);
    else if (task.kind === 'models') out = await doModels(task, cat, model);
    else if (task.kind === 'prices') out = await doPrices(task, cat);
    else out = await doSweep(task, cat);
    if (out.usage) await addRunUsage(runId, out.usage);
    await finishTask(task.id, !out.retry, out.result, Boolean(out.retry));
    return { state: 'done', kind: task.kind, task: label, result: out.result, costUsd: out.usage?.costUsd || 0 };
  } catch (e: any) {
    const msg = String(e?.message || e).slice(0, 300);
    console.error('[catalog]', label, e?.status || '', msg);
    // Tarmoq/limit xatolari vaqtinchalik — vazifa navbatga qaytadi (3 urinishgacha)
    await finishTask(task.id, false, { error: msg }, true);
    return { state: 'done', kind: task.kind, task: label, result: { error: msg }, costUsd: 0 };
  }
}
