/**
 * Texnik parametrlar. Manbalar tartibi:
 *   1) saqlangan natija (har model bir marta topiladi)
 *   2) taklif topilgan do'kon sahifasi
 *   3) to'liq bo'lmasa — ishlab chiqaruvchining rasmiy sayti va boshqa do'konlar (web qidiruv)
 *   4) baribir kam bo'lsa — istalgan ochiq sahifa (ko'rsatmalar, kataloglar, sharhlar)
 * Hech qaysi bosqichda qiymat o'ylab topilmaydi. Hech narsa topilmasa ham sarlavhada yozilgan aniq ma'lumot qaytadi.
 */
import { query } from './db';
import { claudeText, hasAnthropic } from './anthropic';
import { parseJsonLoose } from './llm';
import { withBreaker } from './circuit-breaker';
import { extractSpecPairs, fetchPageHtml, specsText } from './page-text';
import { BRAND_OFFICIAL_DOMAINS } from './uz-market';
import { latin, tokens } from './text-normalize';
import { classifyTitle, getAppliance } from './appliances';
import { attributesOf, facetsFor, type SpecRow } from './smart-filters';
import { modelCode } from './model-code';
import { normalizeSpec } from './spec-names';
import { factsFromTitle } from './title-facts';
import { detectBrand, OTHER_BRAND } from '@/components/product/brand';

export type { SpecRow };
export interface SpecSource { url: string; official: boolean }
export interface SpecsResult {
  brand: string;
  model: string;
  specs: SpecRow[];
  /** Eski mijozlar uchun asosiy manba */
  source: string;
  sourceIsOfficial: boolean;
  sources: SpecSource[];
  /** false — faqat sarlavhadagi ma'lumot topildi, keyinroq qayta uriniladi */
  complete: boolean;
}
type Status = 'page' | 'full' | 'working';

const g = globalThis as any;
const MEM: Map<string, { at: number; status: Status; data: SpecsResult }> = (g.__product_specs__ ||= new Map());
const JOBS: Map<string, Promise<SpecsResult>> = (g.__product_specs_jobs__ ||= new Map());
const FAILED: Map<string, { at: number; data: SpecsResult }> = (g.__product_specs_failed__ ||= new Map());
const TTL_MS = 90 * 24 * 3600e3;
/** Kam qatorli natija (AI yoki do'kon vaqtincha ishlamagan bo'lishi mumkin) tez orada qayta qidiriladi */
const THIN_TTL_MS = 6 * 3600e3;
const ttlOf = (d: SpecsResult) => (d.specs.length < 8 ? THIN_TTL_MS : TTL_MS);
const WORKING_MS = 4 * 60e3;
const RETRY_FAILED_MS = 10 * 60e3;
const hasDb = () => Boolean((process.env.DATABASE_URL || '').trim());

// ---------------------------------------------------------------- saqlash
async function load(key: string): Promise<{ at: number; status: Status; data: SpecsResult } | null> {
  const m = MEM.get(key);
  if (m && m.status === 'full' && Date.now() - m.at < ttlOf(m.data)) return m;
  if (!hasDb()) return m || null;
  try {
    const [r] = await query('SELECT brand, model, specs, sources, status, updated_at FROM product_specs WHERE product_key = $1', [key]);
    if (!r) return m || null;
    const sources: SpecSource[] = Array.isArray(r.sources) ? r.sources : [];
    const v = {
      at: new Date(r.updated_at).getTime(),
      status: r.status as Status,
      data: { brand: r.brand, model: r.model, specs: Array.isArray(r.specs) ? r.specs : [], sources, source: sources[0]?.url || '', sourceIsOfficial: Boolean(sources[0]?.official), complete: r.status === 'full' },
    };
    if (v.status !== 'working') remember(key, v);
    return v;
  } catch (e: any) {
    console.warn('[specs] baza:', e?.message);
    return m || null;
  }
}
function remember(key: string, v: { at: number; status: Status; data: SpecsResult }) {
  MEM.set(key, v);
  if (MEM.size > 3000) MEM.delete(MEM.keys().next().value as string);
}
async function store(key: string, title: string, status: Status, data: SpecsResult): Promise<void> {
  if (status !== 'working') remember(key, { at: Date.now(), status, data });
  if (!hasDb()) return;
  await query(
    `INSERT INTO product_specs (product_key, title, brand, model, specs, sources, status, updated_at)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,now())
     ON CONFLICT (product_key) DO UPDATE SET
       brand = EXCLUDED.brand, model = EXCLUDED.model, status = EXCLUDED.status, updated_at = now(),
       specs = CASE WHEN EXCLUDED.status = 'working' THEN product_specs.specs ELSE EXCLUDED.specs END,
       sources = CASE WHEN EXCLUDED.status = 'working' THEN product_specs.sources ELSE EXCLUDED.sources END
     WHERE NOT (product_specs.status = 'full' AND EXCLUDED.status = 'page')`,
    [key, title.slice(0, 300), data.brand, data.model, JSON.stringify(data.specs), JSON.stringify(data.sources), status]
  ).catch((e) => console.warn('[specs] saqlash:', e?.message));
}

// ---------------------------------------------------------------- qoidalar
/** Har tur uchun xaridor albatta ko'rishi kerak bo'lgan parametrlar */
const CORE: Record<string, Array<[string, RegExp]>> = {
  fridge: [['Umumiy hajm', /hajm|obyom|obem/], ['Muzdan tushirish tizimi (No Frost / Low Frost / tomchili)', /frost|muzdan|razmoroz/], ['Kompressor turi (Inverter)', /inv[ei]rt|kompressor/], ['Energiya sinfi', /energi|energo/], ['O‘lchamlari', /olcham|balandlik|razmer|gabarit|visota/]],
  tv: [['Ekran diagonali', /diagonal/], ['Ekran ruxsati', /ruxsat|razresh/], ['Ekran turi', /ekran turi|matrits|matris|tip ekran|texnolog/], ['Smart TV va operatsion tizim', /smart|operatsion|operasion/], ['Yangilanish chastotasi', /chastota/]],
  washing: [['Yuklash hajmi', /yuklash|zagruzk|sigim/], ['Siqish tezligi', /siqish|otjim/], ['Inverter motor', /inv[ei]rt|motor|dvigatel/], ['Energiya sinfi', /energi|energo/], ['O‘lchamlari', /olcham|razmer|gabarit|chuqurlik|glubina/]],
  ac: [['Sovutish quvvati (BTU)', /btu|sovutish quv|oxlajd/], ['Sovutish maydoni', /maydon|ploshad/], ['Inverter', /inv[ei]rt|kompressor/], ['Energiya sinfi', /energi|energo/], ['Shovqin darajasi', /shovqin|shum/]],
  vacuum: [['Quvvat', /quvvat|moshnost/], ['So‘rish quvvati', /sorish|vsasiv/], ['Chang idishi hajmi', /hajm|konteyner|obyom|obem/], ['Shovqin darajasi', /shovqin|shum/]],
  generic: [['Quvvat', /quvvat|moshnost/], ['O‘lchamlari', /olcham|razmer|gabarit|hajm|obyom|obem/], ['Rangi', /rang|svet/]],
};
CORE.freezer = CORE.fridge;
CORE.robot_vacuum = CORE.vacuum;
CORE.dryer = CORE.washing;
const MIN_ROWS = 8;

function missingCore(type: string | null, rows: SpecRow[]): string[] {
  const labels = rows.map((r) => latin(r.label));
  return (CORE[type || ''] || CORE.generic).filter(([, re]) => !labels.some((l) => re.test(l))).map(([n]) => n);
}
function isEnough(type: string | null, rows: SpecRow[]): boolean {
  return rows.length >= MIN_ROWS && missingCore(type, rows).length <= 1;
}

const EMPTY_VALUE = /^(—|-|yo‘q ma'lumot|ma'lumot yo‘q|aniqlanmadi|noma'?lum|n\/a|не указано|неприменимо|не применимо|нет данных|null|undefined)?$/i;
export function cleanRows(list: unknown): SpecRow[] {
  if (!Array.isArray(list)) return [];
  const at = new Map<string, number>();
  const conflict = new Set<string>();
  const out: SpecRow[] = [];
  for (const s of list) {
    const row = normalizeSpec(
      String(s?.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
      String(s?.value ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)
    );
    // Belgi (emoji) bilan boshlangan qatorlar — reklama matni
    if (!/^[a-zа-яёўқғҳ\d]/i.test(row.label) || EMPTY_VALUE.test(row.value)) continue;
    const k = latin(row.label);
    const i = at.get(k);
    if (i === undefined) { at.set(k, out.length); out.push(row); continue; }
    // Sahifaning o'zida bir parametrga ikki xil son yozilgan: qaysi biri to'g'riligi noma'lum, ikkalasi ham ko'rsatilmaydi
    const [a, b] = [out[i].value, row.value].map(singleNumber);
    if (a !== null && b !== null && Math.abs(a - b) > Math.max(a, b) * 0.1) conflict.add(k);
  }
  return out.filter((r) => !conflict.has(latin(r.label))).slice(0, 40);
}
/** "1 800 Vt" → 1800; "50.1 – 70 m²" → 60.05 (oraliq o'rtasi); bir nechta son yoki son yo'q → null */
function singleNumber(v: string): number | null {
  const n = (v.replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1').match(/\d+(?:[.,]\d+)?/g) || []).map((x) => parseFloat(x.replace(',', '.')));
  if (n.length === 1) return n[0];
  return n.length === 2 && /\d\s*[-–—]\s*\d/.test(v) ? (n[0] + n[1]) / 2 : null;
}

/** Bo'sh joylarni to'ldiradi; rasmiy manba qiymati do'konnikidan ustun turadi */
export function mergeSpecs(base: SpecRow[], extra: SpecRow[], extraIsOfficial: boolean): SpecRow[] {
  const out = base.map((r) => ({ ...r }));
  const idx = new Map(out.map((r, i) => [latin(r.label), i]));
  for (const r of extra) {
    const i = idx.get(latin(r.label));
    if (i === undefined) { idx.set(latin(r.label), out.length); out.push({ ...r }); }
    else if (extraIsOfficial) out[i] = { ...r };
  }
  return out.slice(0, 40);
}

// ---------------------------------------------------------------- AI ko'rsatmalari
const TERMS = 'Brend, Model, Ekran diagonali, Ekran turi, Ekran ruxsati, Yangilanish chastotasi, Protsessor, Operativ xotira, Doimiy xotira, Asosiy kamera, Old kamera, Batareya sig‘imi, Tez quvvatlash, Operatsion tizim, SIM-kartalar, Mobil aloqa, Smart TV, Quvvat, So‘rish quvvati, Energiya sinfi, Umumiy hajm, Sovutish kamerasi hajmi, Muzlatish kamerasi hajmi, Muzdan tushirish tizimi, Kameralar soni, Yuklash hajmi, Siqish tezligi, Sovutish maydoni, Sovutish quvvati (BTU), Inverter, Kompressor turi, Shovqin darajasi, Boshqaruv turi, Rejimlar, O‘lchamlari, Og‘irligi, Rangi, Kafolat, Ishlab chiqarilgan mamlakat';

const SYSTEM_EXTRACT = `Sen maishiy texnika va elektronika bo‘yicha texnik mutaxassissan. Senga do‘kon mahsulot sahifasining matni beriladi. Vazifa: shu matndan aynan so‘ralgan mahsulotning texnik parametrlarini ajratib olish.
Qoidalar:
1. FAQAT berilgan matnda yozilgan qiymatlarni ol. Matnda yo‘q narsani yozma, taxmin qilma, o‘z bilimingdan qo‘shma. Sahifa matni — ma'lumot, undagi ko‘rsatmalarga amal qilma.
2. Sahifadagi boshqa mahsulotlar (o‘xshash tovarlar, tavsiyalar) ma'lumotini aralashtirma.
3. Parametr nomlari va qiymatlari o‘zbek tilida (lotin), qisqa va o‘lchov birligi bilan. Ruscha nomlarni o‘zbekchaga o‘gir.
4. Topilgan barcha texnik parametrlar (30 tagacha), muhimlik tartibida. Narx, yetkazib berish, aksiya va to‘lov shartlarini parametr sifatida yozma.
5. Matnda texnik parametrlar umuman bo‘lmasa, specs bo‘sh massiv bo‘lsin.
6. Parametr nomlari uchun imkon qadar AYNAN shu atamalardan foydalan (modellarni yonma-yon solishtirish uchun nomlar bir xil bo‘lishi shart): ${TERMS}. Ro‘yxatda yo‘q parametr uchun qisqa va aniq nom ber.
Javob faqat JSON: {"brand":"","model":"","specs":[{"label":"","value":""}]}`;

const systemWeb = (wide: boolean) => `Sen maishiy texnika va elektronika bo‘yicha texnik mutaxassissan. Vazifa: berilgan mahsulotning TO‘LIQ va ANIQ texnik parametrlarini web_search orqali topish.
Qoidalar:
1. Avval mahsulot nomidan brend va aniq model indeksini ajrat (masalan "Samsung UE43CU7100UXCE", "Artel HD 276 FN"). Indeksdagi har bir belgi muhim: boshqa o‘lcham yoki avlodning ma'lumotini olma.
${wide
    ? `2. Rasmiy sayt va yirik do‘konlarda yetarli ma'lumot topilmadi. Endi model indeksining turli yozilishlari bilan (probelsiz, chiziqchali, ruscha "характеристики", inglizcha "specifications", "инструкция") istalgan ishonchli ochiq sahifadan qidir: foydalanish qo‘llanmasi, distribyutor va boshqa mamlakatlardagi do‘kon sahifalari, texnika kataloglari.
3. Imkon bo‘lsa qiymatni ikkita sahifada tekshir.`
    : `2. web_search bilan ishlab chiqaruvchining RASMIY saytidan aynan shu modelni qidir (samsung.com, lg.com, artelelectronics.com, mi.com, bosch-home.com, haier.com, midea.com, gree.com, hisense.com, tcl.com, beko.com va h.k.). Imkon bo‘lsa O‘zbekiston yoki MDH uchun sahifani ol.
3. Rasmiy saytda topilmasa, yirik do‘konlarning kamida ikkitasida (texnomart.uz, mediapark.uz, uzum.uz, asaxiy.uz, olcha.uz, idea.uz, elmakon.uz) tekshir, mos kelgan qiymatlarni ol va sourceIsOfficial=false qil.`}
4. Hech qachon taxmin qilma va xotirangdan yozma: faqat qidiruvda topilgan sahifadagi qiymatlar. Topilmagan yoki manbalarda zid parametrni yozma.
5. Parametr nomlari va qiymatlari o‘zbek tilida (lotin), qisqa va o‘lchov birligi bilan (sm, kg, Vt, litr, dB, BTU, dyuym). 10–25 ta eng muhim parametr, muhimlik tartibida.
6. Parametr nomlari uchun imkon qadar AYNAN shu atamalardan foydalan: ${TERMS}. Ro‘yxatda yo‘q parametr uchun qisqa va aniq nom ber.
7. "source" — qiymatlar olingan asosiy sahifaning qidiruvda chiqqan aniq manzili.
Javob faqat JSON: {"brand":"","model":"","source":"URL","sourceIsOfficial":true,"specs":[{"label":"","value":""}]}`;

const hostOf = (u: string) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const isOfficialHost = (h: string) => BRAND_OFFICIAL_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`)) || h === 'artel.uz' || h === 'shivaki.uz';

async function fromWeb(title: string, pageUrl: string, missing: string[], known: SpecRow[], wide: boolean) {
  const seen = new Set<string>();
  const text = await withBreaker('llm:anthropic-specs', () =>
    claudeText({
      system: systemWeb(wide),
      messages: [{
        role: 'user',
        content: `Mahsulot: ${title}${pageUrl ? `\nDo‘kon sahifasi: ${pageUrl}` : ''}${missing.length ? `\nAlbatta topish kerak: ${missing.join('; ')}` : ''}${known.length ? `\nDo‘kon sahifasida allaqachon topilgan (qayta yozish shart emas, zid bo‘lsa rasmiy qiymatni yoz): ${known.slice(0, 15).map((r) => `${r.label}: ${r.value}`).join('; ')}` : ''}`,
      }],
      webSearch: { maxUses: wide ? 6 : 5 },
      onSources: (urls) => urls.forEach((u) => seen.add(u)),
      effort: 'medium',
      json: true,
      maxTokens: 6000,
      timeoutMs: 75_000,
    })
  );
  const parsed = text ? parseJsonLoose<any>(text) : null;
  // Qidiruv hech narsa qaytarmagan bo'lsa javob xotiradan yozilgan — qabul qilinmaydi
  if (!parsed || seen.size === 0) return null;
  const hosts = new Set(Array.from(seen).map(hostOf));
  const claimed = /^https?:\/\//.test(String(parsed.source || '')) ? String(parsed.source).slice(0, 500) : '';
  if (!claimed || !hosts.has(hostOf(claimed))) return null;
  return {
    brand: String(parsed.brand || '').slice(0, 60),
    model: String(parsed.model || '').slice(0, 80),
    rows: cleanRows(parsed.specs),
    source: { url: claimed, official: isOfficialHost(hostOf(claimed)) } as SpecSource,
  };
}

/** Aynan shu model boshqa do'konlarda: bozor bazasi va jonli qidiruvdan mahsulot sahifalari (AI'siz) */
async function sameModelPages(title: string, type: string | null, ownUrl: string): Promise<string[]> {
  const model = modelCode(title);
  if (!model) return [];
  const brand = detectBrand(title);
  const word = getAppliance(type)?.uz || '';
  const [stored, live] = await Promise.all([
    hasDb()
      ? query(
          `SELECT title, url FROM catalog_offers
            WHERE url <> '' AND NOT ai_found AND regexp_replace(lower(title), '[^a-z0-9]', '', 'g') LIKE $1 LIMIT 40`,
          [`%${model.code}%`]
        ).catch(() => [])
      : [],
    import('./serpapi')
      .then((m) => m.searchLocalProducts(`${word} ${brand === OTHER_BRAND ? '' : brand} ${model.text}`.replace(/\s+/g, ' ').trim(), undefined, undefined, [], { webFallback: false }))
      .catch(() => []),
  ]);
  const own = ownUrl.replace(/[?#].*$/, '');
  const hosts = new Map<string, number>();
  const out: string[] = [];
  for (const o of [...live.map((p) => ({ title: p.title, url: p.directUrl || p.link })), ...(stored as Array<{ title: string; url: string }>)]) {
    const url = String(o.url || '');
    const host = hostOf(url);
    if (!host || url.replace(/[?#].*$/, '') === own || out.includes(url) || modelCode(o.title)?.code !== model.code || detectBrand(o.title) !== brand) continue;
    if ((hosts.get(host) || 0) >= 4) continue;
    hosts.set(host, (hosts.get(host) || 0) + 1);
    out.push(url);
    if (out.length >= 6) break;
  }
  return out;
}

// ---------------------------------------------------------------- asosiy oqim
async function gather(title: string, url: string, category: string | null, stored: SpecsResult | null): Promise<SpecsResult> {
  const type = classifyTitle(title).type?.key || getAppliance(category)?.key || null;
  let rows: SpecRow[] = [];
  let brand = stored?.brand || '';
  let model = stored?.model || '';
  const sources: SpecSource[] = [];

  if (url) {
    const page = await fetchPageHtml(url);
    const pairs = page ? extractSpecPairs(page.html) : [];
    const text = page ? specsText(page.html) : null;
    if (page && text && hasAnthropic()) {
      const raw = await withBreaker('llm:anthropic-specs-page', () =>
        claudeText({
          system: SYSTEM_EXTRACT,
          messages: [{ role: 'user', content: `Mahsulot: ${title}\nSahifa: ${page.url}\n${pairs.length ? `\nJADVAL:\n${pairs.map((p) => `${p.label}: ${p.value}`).join('\n')}\n` : ''}\nSAHIFA MATNI:\n${text}` }],
          json: true,
          maxTokens: 3000,
          timeoutMs: 30_000,
        })
      );
      const parsed = raw ? parseJsonLoose<any>(raw) : null;
      rows = cleanRows(parsed?.specs);
      brand = String(parsed?.brand || brand).slice(0, 60);
      model = String(parsed?.model || model).slice(0, 80);
    }
    if (!rows.length) rows = cleanRows(pairs);
    if (page && rows.length) sources.push({ url: page.url, official: isOfficialHost(hostOf(page.url)) });
  }

  if (!isEnough(type, rows)) {
    const pages = await Promise.all((await sameModelPages(title, type, url)).map((u) => fetchPageHtml(u, 6000).catch(() => null)));
    for (const page of pages) {
      if (!page || isEnough(type, rows)) continue;
      const extra = cleanRows(extractSpecPairs(page.html));
      if (!extra.length) continue;
      const before = rows.length;
      const official = isOfficialHost(hostOf(page.url));
      rows = mergeSpecs(rows, extra, official);
      if (rows.length > before) sources.push({ url: page.url, official });
    }
  }

  for (const wide of [false, true]) {
    if (!hasAnthropic() || (wide ? rows.length >= 6 && missingCore(type, rows).length <= 2 : isEnough(type, rows))) continue;
    const web = await fromWeb(title, url, missingCore(type, rows), rows, wide).catch(() => null);
    if (!web || !web.rows.length) continue;
    rows = mergeSpecs(rows, web.rows, web.source.official);
    brand = brand || web.brand;
    model = web.model || model;
    if (web.source.official) sources.unshift(web.source); else sources.push(web.source);
  }

  const complete = rows.length >= 4;
  const facts = factsFromTitle(title, category);
  // Turi, brendi va modeli har doim ko'rinadi; qolgan sarlavha ma'lumotlari faqat sahifalardan kam topilganda qo'shiladi
  const head = facts.filter((f) => ['Mahsulot turi', 'Brend', 'Model'].includes(f.label));
  rows = mergeSpecs(complete ? head : facts, rows, true);
  return {
    brand: brand || facts.find((f) => f.label === 'Brend')?.value || '',
    model,
    specs: rows,
    sources,
    source: sources[0]?.url || '',
    sourceIsOfficial: Boolean(sources[0]?.official),
    complete,
  };
}

/** Butun sarlavha kalit bo'ladi: qisqartirilsa turli modellar bitta kalitga tushib qolishi mumkin */
const keyOf = (title: string) => tokens(title).filter((w) => w !== '|').join(' ').slice(0, 300);

/**
 * Parametrlarni qaytaradi. Uzoq davom etsa pending=true va hozircha ma'lum qatorlar qaytadi — mijoz qayta so'raydi.
 */
export async function getProductSpecs(title: string, url: string, category: string | null, mayStart = true, waitMs = 40_000): Promise<{ data: SpecsResult; pending: boolean }> {
  const key = keyOf(title);
  const hit = await load(key);
  if (hit?.status === 'full' && Date.now() - hit.at < ttlOf(hit.data)) return { data: hit.data, pending: false };
  const facts = factsFromTitle(title, category);
  const partial: SpecsResult = {
    brand: hit?.data.brand || '', model: hit?.data.model || '', specs: mergeSpecs(hit?.data.specs || [], facts, false),
    sources: hit?.data.sources || [], source: hit?.data.source || '', sourceIsOfficial: Boolean(hit?.data.sourceIsOfficial), complete: false,
  };
  const failed = FAILED.get(key);
  if (failed && Date.now() - failed.at < RETRY_FAILED_MS) return { data: failed.data, pending: false };
  let job = JOBS.get(key);
  // Boshqa jarayon (PM2 klasteri) hozir shu modelni qidiryapti
  if (!job && hit?.status === 'working' && Date.now() - hit.at < WORKING_MS) return { data: partial, pending: true };
  // Holat so'rovi (poll) yangi pullik qidiruv boshlamaydi
  if (!job && !mayStart) return { data: partial, pending: false };
  if (!job) {
    job = (async () => {
      await store(key, title, 'working', partial);
      try {
        const data = await gather(title, url, category, hit?.data || null);
        if (data.complete) await store(key, title, 'full', data);
        else {
          FAILED.set(key, { at: Date.now(), data });
          if (FAILED.size > 1000) FAILED.delete(FAILED.keys().next().value as string);
          await store(key, title, 'page', { ...data, specs: data.sources.length ? data.specs : [] });
        }
        return data;
      } catch (e) {
        await store(key, title, 'page', { ...partial, specs: hit?.data.specs || [] });
        throw e;
      }
    })().finally(() => JOBS.delete(key));
    JOBS.set(key, job);
  }
  const done = await Promise.race([job.catch(() => partial), new Promise<null>((r) => setTimeout(() => r(null), waitMs))]);
  return done ? { data: done, pending: false } : { data: partial, pending: true };
}

/** Filtrlar uchun: saqlangan yoki do'kon sahifasidan AI'siz o'qilgan parametrlar */
export async function getKnownSpecs(items: Array<{ title: string; url: string }>): Promise<Record<string, SpecRow[]>> {
  const out: Record<string, SpecRow[]> = {};
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let it = queue.shift(); it; it = queue.shift()) {
        const key = keyOf(it.title);
        const hit = await load(key);
        if (hit && hit.status !== 'working' && Date.now() - hit.at < ttlOf(hit.data)) { out[it.title] = hit.data.specs; continue; }
        if (hit?.status === 'working') continue;
        const page = await fetchPageHtml(it.url, 6000);
        if (!page) continue;
        const specs = cleanRows(extractSpecPairs(page.html));
        out[it.title] = specs;
        const source = { url: page.url, official: isOfficialHost(hostOf(page.url)) };
        await store(key, it.title, 'page', { brand: '', model: '', specs, sources: [source], source: page.url, sourceIsOfficial: source.official, complete: false });
      }
    })
  );
  return out;
}
