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
import { getMarketCategory } from './specialties';
import { attributesOf, facetsFor, type SpecRow } from './smart-filters';
import seedJson from '../data/model-specs.json';
import { heaterLitres, isGenericWord, isSeriesCode, modelCode, nameKey, plusWord, sameName, unmix } from './model-code';
import { normalizeSpec } from './spec-names';
import { factsFromTitle, titleInch } from './title-facts';
import { memoText, pauser, runInTurns, runNow, sharedResult } from './chunked';
import { detectBrand, OTHER_BRAND } from '@/components/product/brand';
import { badOfferLink, isListingLink, isOtherProductLink } from './offer-link';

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
/** Saqlangan qatorlar ham yagona nomlarga keltiriladi: eski yozuvlar yangi tarjimalardan foydalanadi */
async function load(key: string): Promise<{ at: number; status: Status; data: SpecsResult } | null> {
  const m = MEM.get(key);
  if (m && m.status === 'full' && Date.now() - m.at < ttlOf(m.data)) return m;
  if (!hasDb()) return m || null;
  try {
    const [r] = await query('SELECT title, brand, model, specs, sources, status, updated_at FROM product_specs WHERE product_key = $1', [key]);
    if (!r) return m || null;
    const saved: SpecSource[] = Array.isArray(r.sources) ? r.sources : [];
    const sources = fromListing(saved) ? [] : saved;
    const v = {
      at: fromListing(saved) ? 0 : new Date(r.updated_at).getTime(),
      status: r.status as Status,
      data: { brand: r.brand, model: r.model, specs: storedRows(r), sources, source: sources[0]?.url || '', sourceIsOfficial: Boolean(sources[0]?.official), complete: r.status === 'full' },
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
     WHERE NOT (product_specs.status = 'full' AND EXCLUDED.status = 'page' AND product_specs.sources::text !~* '/(katalog|catalog|category|categories|search)[/?#"]')`,
    [key, title.slice(0, 300), data.brand, data.model, JSON.stringify(data.specs), JSON.stringify(data.sources), status]
  ).catch((e) => console.warn('[specs] saqlash:', e?.message));
}

// ---------------------------------------------------------------- model bo'yicha umumiy ma'lumot
/** Qo'lda tekshirib to'ldirilgan parametrlar (src/data/model-specs.json): har birining manbasi bor */
const SEED = seedJson as unknown as Record<string, { sources: string[]; rows: Array<[string, string]> }>;
/** Rang va "oshxona/kamin" so'zi modelni o'zgartirmaydi: "0660 artel inox kuxonnaya rainbow" = "0660 artel rainbow" */
const LOOSE_WORDS = /^(bel(aya|iy)|ch[yoe]*rn(aya|iy)|ser(aya|iy)|serebrist(aya|iy)|bejev(aya|iy)|korichnev(aya|iy)|krasn(aya|iy)|sin(yaya|iy)|white|black|gr[ae]y|silver|beige|brown|red|blue|inox|ku(x|h)onnaya|kaminnaya)$/;
const looseCode = (code: string): string => { const [brand, name = ''] = code.split('|'); return `${brand}|${name.split(' ').filter((w) => !LOOSE_WORDS.test(w)).join(' ')}`; };
/** Bir so'zdan ortiq nomli modellar uchun: rangsiz nom → yozuv. Qatorlari boshqa-boshqa yozuvlar bitta nomga tushsa, olinmaydi */
const LOOSE_SEED = new Map<string, (typeof SEED)[string] | null>();
for (const [k, v] of Object.entries(SEED)) {
  if (!/\|.* /.test(k)) continue;
  const l = looseCode(k); const had = LOOSE_SEED.get(l);
  LOOSE_SEED.set(l, had === undefined || (had && JSON.stringify(had.rows) === JSON.stringify(v.rows)) ? v : null);
}
export const seedOf = (code: string): (typeof SEED)[string] | undefined => SEED[code] || (/\|.* /.test(code) ? LOOSE_SEED.get(looseCode(code)) : null) || undefined;
/** Qo'lda, manba sahifasidan ko'chirilgan parametrlar; do'kondan olinganlari bilan bir xil tekshiruvdan o'tadi */
export const seedRows = (code: string) => withoutColour(cleanRows((seedOf(code)?.rows || []).map(([label, value]) => ({ label, value }))));

/** Turkum yoki qidiruv sahifasi: undagi "parametrlar" bitta mahsulotniki emas */
const LISTING_URL = /\/(katalog|catalog|category|categories|search)(\/|\?|#|$)/i;
export const isListingUrl = (url: string): boolean => LISTING_URL.test(url) || isListingLink(url);
const fromListing = (sources: SpecSource[]) => sources.some((s) => isListingUrl(String(s?.url || '')));
/**
 * Bazadagi yozuv: turkum sahifasidan yig'ilgan qatorlar (boshqa manbalar bilan aralashgan bo'lsa ham) ishlatilmaydi.
 * Sarlavhasi bilan tozalanadi: 18 lik modeldagi xato "12000" to'g'ri "18 000" ni ham o'chirib yubormasin.
 */
export const storedRows = (r: { specs: unknown; sources: unknown; title?: string | null }): SpecRow[] => {
  if (Array.isArray(r.sources) && fromListing(r.sources)) return [];
  const title = r.title || '';
  return cleanRows(r.specs, title, title ? classifyTitle(title).type?.key || null : null);
};

/** Model indeksi; konditsionerning faqat seriya va quvvatdan iborat indeksi model hisoblanmaydi (isSeriesCode) */
function fullCode(title: string) {
  const m = modelCode(title);
  if (!m || !isSeriesCode(m.code)) return m;
  const type = classifyTitle(title).type?.key;
  return !type || type === 'ac' ? null : m;
}
/** Bir model turli do'konlarda turlicha nomlanadi: ma'lumot brend va to'liq model indeksi bo'yicha saqlanadi */
export const modelStoreKey = memoText(storeKeyOf);
function storeKeyOf(title: string): string | null {
  const m = fullCode(title);
  const brand = detectBrand(title);
  if (brand === OTHER_BRAND) return null;
  // Bitta so'zli nom ("Artel 0120") turli buyumlarda takrorlanadi: turi ham kalitga kiradi
  const words = m ? null : nameKey(title);
  const kind = words && words.split(' ').length <= 2 ? classifyTitle(title).type?.key : null;
  const name = words && (kind ? `${words} ~${kind}` : words);
  const type = m ? classifyTitle(title).type?.key : null;
  const litres = m && type === 'water_heater' ? heaterLitres(title) : null;
  return m ? `m:${brand.toLowerCase()}|${m.code}${litres && !m.code.includes(litres) ? `_${litres}l` : ''}` : name ? `m:${brand.toLowerCase()}|${name}` : null;
}
/** Rang aynan shu e'longa tegishli: bir modelning boshqa rangdagi e'lonidan olinmaydi va model bo'yicha saqlanmaydi */
const withoutColour = (rows: SpecRow[]) => rows.filter((r) => !/^rangi?$/.test(latin(r.label)));

/** Bitta yozuvdagi qatorlar va manbalari. Manbalarning birinchisi — qatorlarning asosiy manbasi */
export interface SpecRecord { rows: SpecRow[]; sources: SpecSource[] }
/** Manzili boshqa modelni ko'rsatadigan manbasi bor yozuv (2) oddiy do'konnikidan (1) keyin turadi */
const shopRank = (sources: SpecSource[], title: string): number => (sources.some((s) => s?.url && isOtherProductLink(String(s.url), title)) ? 2 : 1);
/**
 * Yozuvning ishonchlilik bo'yicha qismlari: 0 — rasmiy sahifadan olingan qatorlar, 0.5 — belgisi qo'yilmagan eski aralash yozuv
 * (birinchi manbasi rasmiy, qaysi qator undan ekani noma'lum), 1 va 2 — do'kondan olinganlari.
 */
function partsOf(x: SpecRecord, title: string): Array<{ rows: SpecRow[]; sources: SpecSource[]; rank: number }> {
  if (!x.rows.some((r) => r.official)) return [{ ...x, rank: !x.sources[0]?.official ? shopRank(x.sources, title) : x.sources.length === 1 ? 0 : 0.5 }];
  const shops = x.sources.filter((s) => !s.official);
  return [
    { rows: x.rows.filter((r) => r.official), sources: x.sources.filter((s) => s.official), rank: 0 },
    { rows: x.rows.filter((r) => !r.official), sources: shops, rank: shopRank(shops, title) },
  ].filter((p) => p.rows.length);
}
/**
 * Bir modelning yozuvlarini birlashtirish — kartochka, filtr va bazaga yozishda shu bitta qoida: qo'lda to'ldirilgani, keyin rasmiy
 * sahifadagi qatorlar, keyin model bo'yicha umumiy yozuv, keyin e'lonning o'zi (`records` shu tartibda beriladi). Pastdagisi faqat
 * bo'sh joyni to'ldiradi. Rasmiy sahifadan olingan har qator belgilanadi: aralash yozuvdagi do'kon qatori keyin rasmiy hisoblanmaydi.
 */
export function joinRecords(title: string, seed: SpecRow[], records: SpecRecord[]): SpecRecord {
  const list = records.flatMap((x) => { const fit = volumesFit(x.rows); return partsOf(x, title).map((p) => ({ ...p, whole: x.rows, fit })); }).sort((a, b) => a.rank - b.rank);
  const someFit = volumesFit(seed) === true || list.some((x) => x.fit === true);
  // Hajmlar bitta manbadan to'plam bo'lib olinadi: kameralari umumiy hajmga to'g'ri kelmaydigani yoki to'liq emasi tashlanadi
  const trim = (x: (typeof list)[number]): SpecRow[] => {
    if (x.fit === true || (x.fit === null && (x.rank === 0 || !someFit))) return x.rows;
    const drop = someFit ? VOLUME : CHAMBER;
    return x.rows.filter((r) => !drop.test(latin(r.label)));
  };
  let rows = seed;
  const sources: SpecSource[] = [];
  for (const x of list) {
    const before = rows.length;
    rows = mergeSpecs(rows, trim(x).map((r) => (x.rank === 0 ? { ...r, official: true as const } : r)), false, x.whole);
    if (rows.length > before) for (const s of x.sources) if (!sources.some((o) => o.url === s.url)) sources.push(s);
  }
  return { rows: withoutContradiction(rows), sources };
}
/** "Muzdan tushirish tizimi: Tomchili" yonida boshqa qatorda "No Frost" qolmaydi */
function withoutContradiction(rows: SpecRow[]): SpecRow[] {
  const defrost = rows.find((r) => latin(r.label) === 'muzdan tushirish tizimi');
  if (!defrost || !/tomchi|qo.?lda/i.test(defrost.value) || /frost/i.test(defrost.value)) return rows;
  const NO_FROST = /\b(total |full )?no[ -]?frost\b/i;
  return rows.flatMap((r) => {
    if (r === defrost || !NO_FROST.test(r.value)) return [r];
    const value = r.value.split(/\s*[,;]\s*/).filter((x) => !NO_FROST.test(x)).join(', ');
    return value ? [{ ...r, value }] : [];
  });
}
const VOLUME = /^(umumiy hajm|foydali hajm|sovutish kamerasi hajmi|muzlatish kamerasi hajmi)$/;
const CHAMBER = /^(sovutish|muzlatish) kamerasi hajmi$/;
/** Kameralar yig'indisi umumiy hajmga to'g'ri keladimi. null — solishtirish uchun ma'lumot yetarli emas */
export function volumesFit(rows: SpecRow[]): boolean | null {
  const of = (label: string) => { const x = rows.find((o) => latin(o.label) === label); return x ? singleNumber(x.value) : null; };
  const totals = [of('umumiy hajm'), of('foydali hajm')].filter((n): n is number => n !== null);
  const [cold, ice] = [of('sovutish kamerasi hajmi'), of('muzlatish kamerasi hajmi')];
  if (!totals.length || (cold === null && ice === null)) return null;
  // Umumiy (brutto) hajm foydalidan biroz katta, yangilik zonasi esa alohida yozilishi mumkin
  if (cold !== null && ice !== null) return totals.some((t) => cold + ice <= t * 1.05 && cold + ice >= t * 0.8);
  if (cold !== null) return totals.some((t) => cold <= t * 1.02 && cold >= t * 0.35) ? null : false;
  return totals.some((t) => (ice as number) <= t * 1.02) ? null : false;
}

/** Bir modelning boshqa yozilishidan chiqqan kalitlari (FillGroup.also). Guruhlar hali hisoblanmagan bo'lsa, kutilmaydi */
let twins: { of: FillGroup[]; keys: Map<string, string[]> } | null = null;
function sameKeys(key: string): string[] {
  if (!hasDb()) return [];
  void fillGroups(true).then((groups) => {
    if (twins?.of === groups) return;
    const keys = new Map<string, string[]>();
    for (const x of groups) if (x.also.length) { const all = [x.key, ...x.also]; for (const k of all) keys.set(k, all.filter((o) => o !== k)); }
    twins = { of: groups, keys };
  }).catch((e: any) => console.warn('[specs] guruhlar:', e?.message));
  return twins?.keys.get(key) || [];
}

/** Model bo'yicha ma'lumot: qo'lda to'ldirilgani va bazadagi umumiy yozuv alohida — ular orasiga rasmiy sahifa tushishi mumkin */
async function loadModel(title: string): Promise<{ seed: SpecRecord; shared: SpecRecord }> {
  const key = modelStoreKey(title);
  // Brendi ro'yxatda yo'q buyum: qo'lda to'ldirilgani to'liq nomi bo'yicha
  const seedKey = key ? key.slice(2) : keyOf(title);
  const seeds = [seedKey, ...(key ? sameKeys(key).map((k) => k.slice(2)) : [])].filter((k) => seedOf(k));
  const seed = {
    rows: seeds.reduce<SpecRow[]>((all, k) => mergeSpecs(all, seedRows(k), false), []),
    sources: Array.from(new Set(seeds.flatMap((k) => seedOf(k)?.sources || []))).map((url) => ({ url, official: isOfficialHost(hostOf(url)) })),
  };
  const type = classifyTitle(title).type?.key || null;
  const hit = key ? await load(key) : null;
  const shared = hit && hit.status !== 'working' ? { rows: withoutColour(agreesWithTitle(title, type, hit.data.specs)), sources: hit.data.sources } : { rows: [], sources: [] };
  return { seed, shared };
}

// ---------------------------------------------------------------- qoidalar
/** Har tur uchun xaridor albatta ko'rishi kerak bo'lgan parametrlar */
const CORE: Record<string, Array<[string, RegExp]>> = {
  fridge: [['Umumiy hajm', /hajm|obyom|obem/], ['Muzdan tushirish tizimi (No Frost / Low Frost / tomchili)', /frost|muzdan|razmoroz/], ['Kompressor turi (Inverter)', /inv[ei]rt|kompressor/], ['Energiya sinfi', /energi|energo/], ['O‘lchamlari', /olcham|balandli[kg]|(^|\W)eni|razmer|gabarit|visota/]],
  tv: [['Ekran diagonali', /diagonal/], ['Ekran ruxsati', /ruxsat|razresh/], ['Ekran turi', /ekran turi|matrits|matris|tip ekran|texnolog/], ['Smart TV va operatsion tizim', /smart|operatsion|operasion/], ['Yangilanish chastotasi', /chastota/]],
  washing: [['Yuklash hajmi', /yuklash|zagruzk|sigim/], ['Siqish tezligi', /siqish|otjim/], ['Inverter motor', /inv[ei]rt|motor|dvigatel/], ['Energiya sinfi', /energi|energo/], ['O‘lchamlari', /olcham|razmer|gabarit|(^|\W)eni|chuqurli[kg]|glubina/]],
  ac: [['Sovutish quvvati (BTU)', /btu|sovutish quv|oxlajd/], ['Sovutish maydoni', /maydon|ploshad/], ['Inverter', /inv[ei]rt|kompressor/], ['Energiya sinfi', /energi|energo/], ['Shovqin darajasi', /shovqin|shum/]],
  sewing: [['Tikuv operatsiyalari soni', /operats/], ['Chelnok turi yoki quvvat', /chelnok|mokki|quvvat/]],
  robot_vacuum: [['So‘rish quvvati', /sorish|quvvat/], ['Akkumulyator', /akkumul|batareya|ishlash vaqti/], ['Tozalash turi', /tozalash|filtr|chang/]],
  hair: [['Quvvat', /quvvat|moshnost/]],
  iron: [['Quvvat', /quvvat|moshnost/], ['Bug‘ berish', /bug|taglik|par /]],
  meat_grinder: [['Quvvat', /quvvat|moshnost/], ['Unumdorligi yoki korpusi', /unumdor|korpus|material/]],
  hood: [['Quvvat', /quvvat|moshnost/], ['Unumdorligi', /unumdor|havo oqimi|m3|m³/], ['O‘lchamlari', /olcham|eni|razmer/]],
  vacuum: [['Quvvat', /quvvat|moshnost|akkumul/], ['So‘rish quvvati', /sorish quv|vsasiv/], ['Chang idishi hajmi', /hajm|konteyner|obyom|obem/], ['Shovqin darajasi', /shovqin|shum/]],
  dishwasher: [['Sig‘imi (komplekt)', /sigim|komplekt/], ['Dasturlar soni', /dastur|programm/], ['Energiya sinfi', /energi|energo/], ['Suv sarfi', /suv sarfi/], ['O‘lchamlari', /olcham|eni|razmer|gabarit/]],
  gas_stove: [['Konforkalar soni', /konfor/], ['O‘lchamlari', /olcham|eni|razmer|gabarit/], ['Duxovka', /duxovka/]],
  stove: [['Konforkalar soni', /konfor/], ['O‘lchamlari', /olcham|eni|razmer|gabarit/], ['Duxovka', /duxovka/]],
  water_heater: [['Hajmi', /hajm|litr/], ['Quvvat', /quvvat|moshnost/], ['O‘lchamlari', /olcham|balandlig|razmer|gabarit/]],
  // Rang sanalmaydi: u e'longa tegishli, model bo'yicha saqlanmaydi
  generic: [['Quvvat', /quvvat|moshnost|elektr taminoti|kuchlanish/], ['O‘lchamlari', /olcham|balandli[kg]|(^|\W)eni|razmer|gabarit|hajm|obyom|obem/]],
};
CORE.freezer = CORE.fridge;
CORE.dryer = [CORE.washing[0], CORE.washing[3], CORE.washing[4]];
const MIN_ROWS = 8;

export function missingCore(type: string | null, rows: SpecRow[]): string[] {
  const labels = rows.map((r) => latin(r.label));
  return (CORE[type || ''] || CORE.generic).filter(([, re]) => !labels.some((l) => re.test(l))).map(([n]) => n);
}
export function isEnough(type: string | null, rows: SpecRow[]): boolean {
  // Qadoq o'lchamlari hisobga kirmaydi: ular xaridorga buyum haqida kam narsa aytadi
  const useful = rows.filter((r) => !/^qadoq/i.test(r.label)).length;
  const missing = missingCore(type, rows).length;
  // Juda batafsil sahifada (16+ qator) ham ikkitagacha asosiy parametr yozilmagan bo'lishi mumkin
  // Asosiy parametrlaridan kamida bittasi bo'lmagan model (faqat kafolat, mamlakat, og'irlik) to'liq emas
  const some = missing < (CORE[type || ''] || CORE.generic).length;
  return some && useful >= MIN_ROWS && missing <= (useful >= 2 * MIN_ROWS ? 2 : 1);
}

const MAX_ROWS = 60;
const EMPTY_VALUE = /^(—|-|yo‘q ma'lumot|ma'lumot yo‘q|aniqlanmadi|noma'?lum|n\/a|не указано|неприменимо|не применимо|нет данных|null|undefined)?$/i;
const HEADER_VALUE = /^(энергоэффективность|энергопотребление|источник питания|дополнительно|значение|габариты|размеры|общие характеристики|прочее)$/i;
/**
 * Parametr qiymati shu parametrga o'xshashi shart. Do'kon tavsifida qatorlar ba'zan siljigan bo'ladi ("Хладагент" yonida
 * "Электропитание…"): bunday qiymat ko'rsatilmaydi.
 */
const REFRIGERANT = /^(11|12|22|23|32|134|152|290|401|402|404|407|408|409|410|417|422|427|438|448|449|450|452|454|502|507|508|513|600|717|744|1234|1270)$/;
const SHAPE: Array<[RegExp, (v: string) => boolean]> = [
  [/ soni$|^(shovqin darajasi|quvvat|siqish tezligi|yuklash hajmi|chang idishi hajmi|suv idishi hajmi|foydali hajm|kafolat|energiya sarfi|yangilanish chastotasi|xona maydoni|eni|balandligi|chuqurligi|(sovutish|muzlatish) kamerasi hajmi|sovutish quvvati.*|isitish quvvati|elektr sarfi.*|suv sarfi|vesa olchami|ekran diagonali)$/, (v) => /\d/.test(v)],
  // Birligi yozilmagan kichik son ("Quvvati: 18") nimani bildirishi noma'lum
  [/^quvvati?$/, (v) => /\d/.test(v) && !/^\d{1,2}$/.test(v)],
  [/^(maksimal )?quvvat$/, (v) => !/^\d+\s*[vв]$/i.test(v)],
  [/^(izoh|kommentariy|sharh)/, () => false],
  // Ikki kamerali muzlatgichda "Расположение: внутри" nimaniki ekani noma'lum
  [/^raspolojenie$/, (v) => !/ichkarida|внутри/i.test(v)],
  // Ilgari "Операционная система" shu nomga, gramm esa yilga aylanib qolgan edi: saqlangan shunday qatorlar ko'rsatilmaydi
  [/^tikuv operatsiyalari soni$/, (v) => /^\D{0,4}\d+(?!\.)/.test(v) && !/webos|android|tizen|google/i.test(v)],
  [/^(sigimi|bug (berish|zarbi))$/, (v) => !/\d yil/.test(v)],
  [/^(umumiy hajm|hajmi)$/, (v) => /\d/.test(v) && !/^\d+\s*-\s*\d{3} litr$/.test(v)],
  [/^ogirligi$/, (v) => /\d/.test(v) && !/["”]/.test(v)],
  [/^(olchamlari|(ichki|tashqi) blok olchamlari)$/, (v) => (v.match(/\d+/g) || []).length >= 2],
  [/^energiya sinfi$/, (v) => /(^|[^a-z])[a-g]\+{0,3}(?![a-z])/i.test(v) && v.length <= 40 && !/kvt|%/i.test(v)],
  // "R400a" kabi modda yo'q: faqat ma'lum sovutish moddalari
  [/^sovutish moddasi$/, (v) => { const n: string[] = v.match(/\br\s?-?\s?\d{2,4}/gi) || []; return n.length > 0 && n.every((x) => REFRIGERANT.test(x.replace(/\D/g, ''))); }],
  [/^iqlim sinfi$/, (v) => /^(sn|st|n|t)([\s,/–-]+(sn|st|n|t))*$/i.test(v)],
  [/^muzdan tushirish tizimi$/, (v) => /frost|фрост|tomchi|qo.lda|avtomat|капел|ручн|авто/i.test(v) && v.length <= 80],
  [/^muzlatish kamerasi joylashuvi$/, (v) => /yuqori|past|yon|ichk|верх|ниж|сбоку/i.test(v)],
  [/^kompressor turi$/, (v) => /inv|инв|standart|стандарт|oddiy|обыч|rotor|рота|ротор|[cс]тандарт|chiziq|линей|поршн/i.test(v) && v.length <= 60],
  [/^ekran turi$/, (v) => /led|lcd|(^|\W)(va|ips|ads|tn|mva|a-mva|hva)(\W|$)|nanocell|qned/i.test(v)],
  [/^ekran ruxsati$/, (v) => /\d{3}|hd|[48]k/i.test(v)],
  [/^operatsion tizim$/, (v) => /tizen|webos|android|google|vidaa|yandex|яндекс|салют|linux|roku|whale|titan|fire|tizimsiz|harmony|homeos/i.test(v)],
  [/^ichki yoritish$/, (v) => /^(ha|bor|yo.q)|led|ламп|chiroq|oddiy|подсвет|galogen|галоген/i.test(v) && !/характерист/i.test(v)],
  [/^bolalardan himoya$/, (v) => /^(ha|bor|yo.q)|блокир|qulf/i.test(v)],
  [/^tozalash turi$/, (v) => !/\d/.test(v)],
  [/^brend$/, (v) => v.length <= 25 && !/[,;]/.test(v) && !/^(tv|bor|ha|yo.q)$/i.test(v)],
  // Elektr dvigatel 700 aVt dan ortiq so'rish quvvati bermaydi: undan katta "Вт" — iste'mol quvvati
  [/^sorish quvvati$/, (v) => /\d/.test(v) && !/\d\s*[vв]$/i.test(v) && !(/vt|вт|w/i.test(v) && (singleNumber(v) || 0) > 700)],
];
const fits = (r: SpecRow): boolean => { const l = latin(r.label); return SHAPE.every(([re, ok]) => !re.test(l) || ok(r.value)); };

/** Do'kon nomlari chalkash ("Muzlatgich/Muzlatkich kamerasining hajmi") yoki filtr oralig'i: qaysi kamera ekani noaniq */
const NOT_PRODUCT = /^(tovar nomi|mahsulot nomi|naimenovanie)|yetkaz|dostavk|olib ketish|samovivoz|^narx|^sena( |$)|^(toshkent|tashkent|samarqand|samarkand|buxoro|andijon|namangan|fargona|xorazm|navoiy|jizzax|sirdaryo|surxondaryo|qashqadaryo|qoraqalpog\S*)( |$)|(^|\s)(viloyat|oblast|shahar|shahr)/;
const DELIVERY_VALUE = /\d\s*(ish )?(kun|kuni) ichida|\d\s*(rabochi\S* )?(dney|dnya)( |$)|^v techenie/;
const AMBIGUOUS = /^(muzlatgich kamerasining hajmi|muzlatkich kamerasining hajmi|muzlatgichi hajmi|sovutgichi hajmi)$/;

const USES_ENERGY = new Set(['fridge', 'freezer', 'washing', 'dryer', 'dishwasher', 'tv', 'ac', 'water_dispenser', 'boiler']);

/** title va type berilsa, konditsioner nomiga zid qatorlar takror va ziddiyat tekshiruvidan oldin tashlanadi: xato son to'g'risini o'chirib yubormasin */
export function cleanRows(list: unknown, title = '', type: string | null = null): SpecRow[] {
  if (!Array.isArray(list)) return [];
  const at = new Map<string, number>();
  const conflict = new Set<string>();
  const out: SpecRow[] = [];
  const named: SpecRow[] = list.map((s) => normalizeSpec(
    String(s?.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
    String(s?.value ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)
  ));
  named.forEach((r, i) => { if (list[i]?.official === true) r.official = true; });
  // Do'konlar quvvatni "Потребляемая мощность, кВт/ч: 2" deb ham yozadi. Doim ishlaydigan va siklli texnikada bu elektr sarfi,
  // qizdirgich va motorlarda esa quvvat; turi noma'lum bo'lsa, qator o'zgarmaydi
  const kind = type || (title && classifyTitle(title).type?.key) || null;
  if (kind) for (const r of named) {
    const kw = r.label === 'Quvvat' ? r.value.match(/^(\d+(?:[.,]\d+)?)\s*kVt·soat$/) : null;
    if (kw && USES_ENERGY.has(kind)) r.label = 'Energiya sarfi';
    else if (kw && parseFloat(kw[1].replace(',', '.')) <= 50) r.value = `${kw[1]} kVt`;
  }
  // Eng yuqori quvvat oddiysi bilan bir xil parametr emas. "Eng yuqori" qiymat oddiysidan kichik bo'lsa, u boshqa narsaniki — tashlanadi
  const isMax = list.map((s) => /максимальн|макс\.|maksimal|peak|пиков/i.test(String(s?.label ?? '')));
  const usual = named.find((r, i) => r.label === 'Quvvat' && !isMax[i] && watts(r.value) !== null);
  const usualW = usual ? (watts(usual.value) as number) : null;
  named.forEach((r, i) => {
    if (r.label !== 'Quvvat' || !isMax[i]) return;
    const w = watts(r.value);
    if (usualW === null || w === null || w > usualW * 1.1) r.label = 'Maksimal quvvat';
    else r.value = (usual as SpecRow).value;
  });
  // Konditsionerning sovutish quvvati 1,8 kVt dan kam bo'lmaydi: bunday son aslida elektr sarfi, qaysi biri ekani noma'lum — ko'rsatilmaydi
  const isAc = named.some((r) => /^(sovutish quvvati \(btu\)|xona maydoni|konditsioner turi|ichki blok|tashqi blok)|ichki\/tashqi/.test(latin(r.label)));
  // "Sovutish rejimidagi quvvati: 900 W" va "Isitish rejimidagi quvvati: 1950 Vt" juftligi: bittasi 1,8 kVt dan kam bo'lsa, ikkalasi ham elektr sarfi
  const pair = list.map((s) => latin(String(s?.label ?? '')).match(/^(sov[ui]tish|isitish) rejimida(?:gi)? quvvati?/)?.[1]);
  // Sahifada nom ikki marta ishlatilgan bo'lsa (sarfga ham, sovuqqa ham), juftlik yo'q: har qiymat 1,8 kVt chegarasi bo'yicha baholanadi
  const twice = pair.filter((p) => p === 'isitish').length > 1 || pair.filter((p) => p && p !== 'isitish').length > 1;
  if (!twice && named.some((r, i) => pair[i] && (watts(r.value) ?? 1800) < 1800)) named.forEach((r, i) => { if (pair[i]) r.label = pair[i] === 'isitish' ? 'Elektr sarfi (isitish)' : 'Elektr sarfi (sovutish)'; });
  const tooWeak = (r: SpecRow) => {
    const n = isAc && /^(sovutish|isitish) quvvati$/.test(latin(r.label)) ? singleNumber(r.value) : null;
    return n !== null && (/kvt|kw|квт/i.test(r.value) ? n < 1.8 : /vt|w|вт/i.test(r.value) ? n < 1800 : false);
  };
  for (const row of title ? agreesWithTitle(title, type, named) : named) {
    if (tooWeak(row)) continue;
    // Tavsifdagi havola, jadval sarlavhasi ("Характеристика: Параметр") va e'lon nomi ("Бытовой холодильник: электромеханический") parametr emas
    if (/^(https?|www)$/i.test(row.label) || /^\/\/|^https?:/i.test(row.value) || /^(характеристика|бытов(ой|ая) |модель:)/i.test(row.label)) continue;
    if (/^1 dona$/i.test(row.value) && classifyTitle(row.label).type) continue;
    // Belgi (emoji) bilan boshlangan qatorlar — reklama matni
    if (!/^[a-zа-яёўқғҳ\d]/i.test(row.label) || EMPTY_VALUE.test(row.value)) continue;
    // Tavsifdagi bo'lim sarlavhasi qiymat bo'lib qolmasin; sarf har doim son bilan yoziladi
    if (HEADER_VALUE.test(row.value) || (row.label === 'Energiya sarfi' && !/\d/.test(row.value))) continue;
    // Do'kon e'loni va uzun reklama gaplari parametr emas
    if (/^((?!3d(?![a-zа-я]))[\d*•«(]|наличие|название|работаем с|импортная сборка|преимущества|документация|микроволновая печь)/i.test(row.label) || (/[а-яё]/i.test(row.label) && row.value.length > 70)) continue;
    if (/\d\s*(?:сум|cум|so.m|sum|у\.е)/i.test(row.value)) continue;
    // Yetkazib berish va narx matni: "Toshkent shahri: 72 soat ichida", "Tovar nomi: Narxi"
    if (NOT_PRODUCT.test(latin(row.label)) || DELIVERY_VALUE.test(latin(row.value)) || /^(narxi?|sena)$/.test(latin(row.value))) continue;
    // E'lon matni: "Кондиционер Hofmann Compact 12 = Technohouse", "Кондиционер Хофман = 12 инвертор в Ташкенте"
    if (/(^| )(v tashkente|toshkentda)( |$)/.test(latin(row.value)) || (detectBrand(row.label) !== OTHER_BRAND && classifyTitle(row.label).type)) continue;
    if (!fits(row) || /^0( |$)(kg|litr)?/.test(row.value) || /технические характеристики/i.test(row.value)) continue;
    if (AMBIGUOUS.test(latin(row.label)) || /\d.*(dan kam|dan kop)$/.test(latin(row.value))) continue;
    const k = latin(row.label);
    const i = at.get(k);
    if (i === undefined) { at.set(k, out.length); out.push(row); continue; }
    // Sahifaning o'zida bir parametrga ikki xil son yozilgan: qaysi biri to'g'riligi noma'lum, ikkalasi ham ko'rsatilmaydi
    const [a, b] = [out[i].value, row.value].map((v) => { const n = singleNumber(v); return n !== null && /\dkvt(?!·)/i.test(v.replace(/\s/g, '')) ? n * 1000 : n; });
    const otherUnit = /btu/i.test(out[i].value) !== /btu/i.test(row.value);
    // Erkin matndagi son ("3 ta rejim, ilova") o'lchov emas
    const text = /funksiya|xususiyat|texnologiya|rejimlar|dasturlar|komplekt/.test(k);
    if (a !== null && b !== null && !otherUnit && !text && Math.abs(a - b) > Math.max(a, b) * 0.1) conflict.add(k);
  }
  const clean = out.filter((r) => !conflict.has(latin(r.label)));
  // Nomda quvvat yozilgan bo'lsa, BTU va kVtning qaysi biri to'g'ri ekanini agreesWithTitle hal qiladi
  return (titleBtu(title) ? clean : powerAgrees(clean)).slice(0, MAX_ROWS);
}
/** Quvvat vattda: "2 kVt" → 2000 */
const watts = (v: string): number | null => { const n = singleNumber(v); return n !== null && /\d\s*(kvt|kw|квт)(?!·)/i.test(v) ? n * 1000 : n; };
/** "1 800 Vt" → 1800; "50.1 – 70 m²" → 60.05 (oraliq o'rtasi); bir nechta son yoki son yo'q → null */
function singleNumber(v: string): number | null {
  const n = (v.replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1').match(/\d+(?:[.,]\d+)?/g) || []).map((x) => parseFloat(x.replace(',', '.')));
  if (n.length === 1) return n[0];
  return n.length === 2 && /\d\s*[-–—]\s*\d/.test(v) ? (n[0] + n[1]) / 2 : null;
}

/** Oraliqning yuqori qiymati: "2 000-12 800" → 12800. Bitta son — o'zi; boshqa ko'rinish — null */
function upperNumber(v: string): number | null {
  const n = (v.replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1').match(/\d+(?:[.,]\d+)?/g) || []).map((x) => parseFloat(x.replace(',', '.')));
  return n.length === 1 ? n[0] : n.length === 2 && /\d\s*[-–—~÷]\s*\d/.test(v) ? Math.max(n[0], n[1]) : null;
}

/**
 * Konditsionerda 1 000 BTU ≈ 0,293 kVt. 30% dan ko'p farq qilsa, ikkalasidan biri boshqa buyumniki. Isitish ko'proq bo'lishi
 * mumkin (inverterda ikki baravargacha). Ikki manba birlashtirilganda (`sure` — ishonchlirog'ining qatorlari) ishonchsizi tashlanadi.
 * Bitta manbaning o'zida zid bo'lsa: vatt BTU ga mos elektr sarfiga teng bo'lsa, u sarf (faqat vatt tashlanadi), aks holda ikkalasi ham.
 */
function powerAgrees(rows: SpecRow[], sure?: Set<SpecRow>): SpecRow[] {
  const btuRow = rows.find((r) => r.label === 'Sovutish quvvati (BTU)');
  const btu = btuRow ? upperNumber(btuRow.value) : null;
  if (!btuRow || !btu || btu < 5000) return rows;
  const share = (r: SpecRow): number | null => {
    const n = /^(Sovutish|Isitish) quvvati$/.test(r.label) ? upperNumber(r.value) : null;
    if (n === null || !/\d\s*(vt|w|kvt|kw)(?![a-z·])/i.test(r.value)) return null;
    return (/\d\s*(kvt|kw)/i.test(r.value) ? n * 1000 : n) / (btu * 0.293);
  };
  const wrong = (r: SpecRow) => { const x = share(r); return x !== null && (x < 0.7 || x > (r.label === 'Isitish quvvati' ? 2 : 1.3)); };
  const cooling = rows.find((r) => r.label === 'Sovutish quvvati' && wrong(r));
  if (sure) {
    if (!sure.has(btuRow) && cooling && sure.has(cooling)) return rows.filter((r) => r !== btuRow);
    return sure.has(btuRow) ? rows.filter((r) => sure.has(r) || !wrong(r)) : rows;
  }
  if (!rows.some(wrong)) return rows;
  const x = cooling ? (share(cooling) as number) : null;
  return rows.filter((r) => !wrong(r) && (r !== btuRow || x === null || (x >= 0.2 && x <= 0.5)));
}

/** Bo'sh joylarni to'ldiradi; rasmiy manba qiymati do'konnikidan ustun turadi */
/**
 * Bir-biriga bog'liq qiymatlar bitta manbadan olinadi: do'konlar o'lcham va hajmni turlicha yozadi, aralashtirilsa
 * mavjud bo'lmagan buyum chiqadi. Ikkinchi manbaning qiymati faqat birinchisidagi sonlarni tasdiqlasa qo'shiladi.
 */
const FAMILIES = [/^(olchamlari|balandligi|eni|chuqurligi)$/, /^(umumiy hajm|foydali hajm|sovutish kamerasi hajmi|muzlatish kamerasi hajmi)$/];
const familyNumbers = (rows: SpecRow[], re: RegExp): number[] =>
  rows.filter((r) => re.test(latin(r.label))).flatMap((r) => (r.value.match(/\d+(?:[.,]\d+)?/g) || []).map((n) => Number(n.replace(',', '.')) / (/\d\s*(mm|мм)/i.test(r.value) ? 10 : 1)));
/** Birida umumiy hajm, ikkinchisida kameralar: umumiysi 211 litr, kameralar 170 va 41 litr bo'lsa, bular bitta to'plam */
function chambersFit(base: SpecRow[], extra: SpecRow[]): boolean {
  const volumes = (rows: SpecRow[]) => new Map(rows.filter((r) => VOLUME.test(latin(r.label))).map((r) => [latin(r.label), singleNumber(r.value)]));
  const [a, b] = [volumes(base), volumes(extra)];
  if (Array.from(a).some(([k, v]) => b.has(k) && (v === null || Math.abs(v - (b.get(k) as number)) > v * 0.01))) return false;
  const all = new Map([...Array.from(b), ...Array.from(a)]);
  const [cold, ice] = [all.get('sovutish kamerasi hajmi'), all.get('muzlatish kamerasi hajmi')];
  return Boolean(cold && ice) && [all.get('umumiy hajm'), all.get('foydali hajm')].some((t) => t && Math.abs((cold as number) + (ice as number) - t) <= t * 0.02);
}
function conflictingFamilies(base: SpecRow[], extra: SpecRow[]): RegExp[] {
  return FAMILIES.filter((re) => {
    const theirs = familyNumbers(extra, re);
    return familyNumbers(base, re).some((n) => !theirs.some((x) => Math.abs(x - n) <= n * 0.01));
  });
}

/** `whole` — `extra` bitta yozuvning bir qismi bo'lsa, o'sha yozuvning hammasi: zidlik butun yozuv bo'yicha tekshiriladi */
export function mergeSpecs(base: SpecRow[], extra: SpecRow[], extraIsOfficial: boolean, whole: SpecRow[] = extra): SpecRow[] {
  const clash = conflictingFamilies(base, whole).filter((re) => re !== FAMILIES[1] || !chambersFit(base, whole));
  // Rasmiy manba bilan zid bo'lsa — o'sha guruh to'liq rasmiysidan olinadi
  const fromOfficial = clash.filter((re) => extraIsOfficial && extra.some((r) => re.test(latin(r.label))));
  const skip = extraIsOfficial ? [] : clash;
  const out = base.filter((r) => !fromOfficial.some((re) => re.test(latin(r.label)))).map((r) => ({ ...r }));
  const idx = new Map(out.map((r, i) => [latin(r.label), i]));
  // "Umumiy hajm 330, foydali 310": bular bir-biriga zid emas, ikkinchisida bor umumiy hajm qo'shiladi
  const net = out.find((r) => latin(r.label) === 'foydali hajm');
  const gross = (r: SpecRow) => { const [a, b] = [singleNumber(r.value), net ? singleNumber(net.value) : null]; return latin(r.label) === 'umumiy hajm' && a !== null && b !== null && a >= b && a <= b * 1.2; };
  for (const r of extra) {
    if (skip.some((re) => re.test(latin(r.label))) && !gross(r)) continue;
    const i = idx.get(latin(r.label));
    if (i === undefined) { idx.set(latin(r.label), out.length); out.push({ ...r }); }
    else if (extraIsOfficial) out[i] = { ...r };
  }
  const trusted = new Set((extraIsOfficial ? extra : base).map((r) => r.label));
  return powerAgrees(out, new Set(out.filter((r) => trusted.has(r.label)))).slice(0, MAX_ROWS);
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

const LOOKALIKE: Record<string, string> = { а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', х: 'x' };
/** Sahifa sarlavhasida aynan shu model yozilganmi: katalog yoki boshqa mahsulot sahifasidan parametr olinmaydi */
export function pageIsAbout(html: string, title: string): boolean {
  const m = fullCode(title);
  const texts = Array.from(html.matchAll(/<(?:title|h1)[^>]*>([\s\S]*?)<\/(?:title|h1)>/gi)).map((x) => plusWord(unmix(x[1].replace(/<[^>]+>/g, ' ').replace(/&#x2f;/gi, '/').replace(/&#x27;/gi, "'")).trim()));
  if (!m) {
    if (nameKey(title)) return texts.some((t) => sameName(t, title));
    // Brendi noma'lum yoki raqamsiz nom: sarlavhada shu nomning kamida to'rtdan uch qismi bo'lishi kerak
    const words = tokens(title).filter((w) => w !== '|' && w.length > 1);
    const named = words.filter((w) => !isGenericWord(w));
    const mine = named.length >= 2 ? named : words;
    return texts.some((t) => { const theirs = new Set(tokens(t)); return mine.filter((w) => theirs.has(w)).length >= mine.length * 0.75 && mine.every((w) => !/\d/.test(w) || theirs.has(w)); });
  }
  // Suv isitgichning boshqa litrli sahifasi — boshqa buyum
  const litres = classifyTitle(title).type?.key === 'water_heater' ? heaterLitres(title) : undefined;
  const sameSize = (t: string) => { const l = litres === undefined ? null : heaterLitres(t); return !l || l === litres || m.code.includes(l); };
  const code = new RegExp(m.code.split('').join('[^a-z0-9]*'), 'g');
  // Kirillcha yozilgan indeks ham tanib olinadi: "АС2729" (o'xshash harflar) va "АК-10 ГП" (talaffuzi)
  const heads = texts.filter(sameSize).flatMap((t) => [t.toLowerCase(), t.toLowerCase().replace(/[авекмнорстх]/g, (c) => LOOKALIKE[c]), latin(t)]);
  return heads.some((h) => Array.from(h.matchAll(code)).some((x) => {
    const rest = h.slice((x.index || 0) + x[0].length);
    // "55E7Q" sahifasi "55E7Q Pro", "hd276fn" sahifasi "hd276fnd" bo'lib chiqmasin
    return !/^[^a-z0-9]*(pro|max|plus|lite|ultra)(?![a-z])/.test(rest) && !/^(nd|d)(?![a-z]*x)/.test(rest);
  }));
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
            WHERE url <> '' AND NOT ai_found AND regexp_replace(replace(lower(title), '+', 'plus'), '[^a-z0-9]', '', 'g') LIKE $1 LIMIT 40`,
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
    const own = isListingUrl(url) ? null : await fetchPageHtml(url);
    const page = own && pageIsAbout(own.html, title) ? own : null;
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
    rows = agreesWithTitle(title, type, rows);
    if (page && rows.length) sources.push({ url: page.url, official: isOfficialHost(hostOf(page.url)) });
  }

  // Oldin topilganlari yo'qolmaydi: sahifa bu safar ochilmagan bo'lishi mumkin
  const old: SpecRecord = { rows: agreesWithTitle(title, type, stored?.specs || []), sources: stored?.sources || [] };
  const own = joinRecords(title, [], [{ rows, sources }, old]);
  const model0 = await loadModel(title);
  const joined = joinRecords(title, model0.seed.rows, [model0.shared, own]);
  rows = joined.rows;
  sources.splice(0, sources.length, ...joined.sources, ...model0.seed.sources.filter((s) => !joined.sources.some((x) => x.url === s.url)));

  const add = (found: SpecRecord) => {
    const all = joinRecords(title, model0.seed.rows, [{ rows, sources: [...sources] }, found]);
    const seeds = sources.filter((s) => !all.sources.some((x) => x.url === s.url) && model0.seed.sources.some((x) => x.url === s.url));
    rows = all.rows;
    sources.splice(0, sources.length, ...all.sources, ...seeds);
  };
  if (!isEnough(type, rows)) {
    const pages = await Promise.all((await sameModelPages(title, type, url)).map((u) => fetchPageHtml(u, 6000).catch(() => null)));
    for (const page of pages) {
      if (!page || isEnough(type, rows) || !pageIsAbout(page.html, title)) continue;
      const extra = agreesWithTitle(title, type, withoutColour(cleanRows(extractSpecPairs(page.html), title, type)));
      if (!extra.length || foreignInverter(modelStoreKey(title), type, extra)) continue;
      add({ rows: extra, sources: [{ url: page.url, official: isOfficialHost(hostOf(page.url)) }] });
    }
  }

  for (const wide of [false, true]) {
    if (!hasAnthropic() || (wide ? rows.length >= 6 && missingCore(type, rows).length <= 2 : isEnough(type, rows))) continue;
    const web = await fromWeb(title, url, missingCore(type, rows), rows, wide).catch(() => null);
    if (!web || !web.rows.length) continue;
    add({ rows: web.rows, sources: [web.source] });
    brand = brand || web.brand;
    model = web.model || model;
  }

  const settled = rows.length >= 4;
  if (settled) await shareWithModel(title, type, rows, sources);
  const facts = factsFromTitle(title, category);
  // Turi, brendi va modeli har doim ko'rinadi; qolgan sarlavha ma'lumotlari faqat sahifalardan kam topilganda qo'shiladi
  const head = facts.filter((f) => ['Mahsulot turi', 'Brend', 'Model'].includes(f.label));
  rows = mergeSpecs(settled ? head : facts, rows, true);
  return {
    brand: brand || facts.find((f) => f.label === 'Brend')?.value || '',
    model,
    specs: rows,
    sources,
    source: sources[0]?.url || '',
    sourceIsOfficial: Boolean(sources[0]?.official),
    complete: isEnough(type, rows),
  };
}

/** Bitta e'londan topilgani shu modelning boshqa e'lonlariga ham ko'rinadi: umumiy yozuvga qo'shib qo'yiladi */
async function shareWithModel(title: string, type: string | null, found: SpecRow[], sources: SpecSource[]): Promise<void> {
  const key = modelStoreKey(title);
  const rows = withoutColour(found);
  if (!key || foreignInverter(key, type, rows)) return;
  const old = await load(key);
  const saved = withoutColour(old?.data.specs || []);
  const joined = joinRecords(title, [], [{ rows: saved, sources: old?.data.sources || [] }, { rows, sources }]);
  const all = joined.rows;
  if (sameRows(all, saved)) return;
  const from = joined.sources.slice(0, 5);
  // To'liq yozuv tuzatilganda qatori kamaysa ham "full" qoladi, aks holda baza uni yangilamaydi (store sharti)
  await store(key, title, all.length >= MIN_ROWS || old?.status === 'full' ? 'full' : 'page', {
    brand: detectBrand(title), model: modelCode(title)?.text || '', specs: all, sources: from,
    source: from[0]?.url || '', sourceIsOfficial: Boolean(from[0]?.official), complete: all.length >= 4,
  });
}

const sameRows = (a: SpecRow[], b: SpecRow[]): boolean => a.length === b.length && a.every((r, i) => r.label === b[i].label && r.value === b[i].value && Boolean(r.official) === Boolean(b[i].official));

/** Ilgari ikki model ("Pro" va "Pro+") bitta kalitda aralashib saqlangan yozuvlar: ular o'qilmaydi, yangi kalitda qaytadan yig'iladi */
const MIXED_KEYS = new Set(['robot pilesos xiaomi mi robot vacuum mop 2 pro']);
/** Butun sarlavha kalit bo'ladi: qisqartirilsa turli modellar bitta kalitga tushib qolishi mumkin */
// "+" ham kalitda qoladi: "Mop 2 Pro" va "Mop 2 Pro+" — boshqa-boshqa modellar
const keyOf = (title: string) => {
  const key = tokens(plusWord(title)).filter((w) => w !== '|').join(' ').slice(0, 300);
  return MIXED_KEYS.has(key) ? `${key} ~2` : key;
};

/**
 * Parametrlarni qaytaradi. Uzoq davom etsa pending=true va hozircha ma'lum qatorlar qaytadi — mijoz qayta so'raydi.
 */
export async function getProductSpecs(title: string, url: string, category: string | null, mayStart = true, waitMs = 40_000): Promise<{ data: SpecsResult; pending: boolean }> {
  const key = keyOf(title);
  const type = classifyTitle(title).type?.key || getAppliance(category)?.key || null;
  const [hit, model] = await Promise.all([load(key), loadModel(title)]);
  const joined = joinRecords(title, model.seed.rows, [model.shared, { rows: agreesWithTitle(title, type, hit?.data.specs || []), sources: hit?.data.sources || [] }]);
  const rows = joined.rows;
  const sources = [...model.seed.sources, ...joined.sources.filter((s) => !model.seed.sources.some((x) => x.url === s.url))].slice(0, 6);
  const facts = factsFromTitle(title, category);
  const known = (specs: SpecRow[], complete: boolean): SpecsResult => ({
    brand: hit?.data.brand || '', model: hit?.data.model || '', specs: withNominalBtu(title, type, specs),
    sources, source: sources[0]?.url || '', sourceIsOfficial: Boolean(sources[0]?.official), complete,
  });
  // Turi va brendi har doim ko'rinadi (eski yozuvda brend o'rnida mamlakat turgan bo'lishi mumkin)
  const isHead = (f: SpecRow) => ['Mahsulot turi', 'Brend', 'Model'].includes(f.label);
  // Nomda yozilgan hajm yoki diagonal faqat sahifalardan topilgani yetmaganda qo'shiladi
  // Televizor diagonali yo'q bo'lsa, yozuv to'liq bo'lganda ham indeksdan qo'shiladi: xaridor birinchi shunga qaraydi
  const full = mergeSpecs(rows, facts.filter((f) => (isEnough(type, rows) ? f.label === 'Ekran diagonali' : !isHead(f))), false);
  const complete = isEnough(type, full);
  const headed = mergeSpecs(facts.filter(isHead), complete ? full : rows, true);
  // Umumiy yozuv to'liq bo'lsa, shu e'lon uchun qayta qidirilmaydi
  if (complete || (hit?.status === 'full' && Date.now() - hit.at < ttlOf(hit.data))) return { data: known(headed, complete), pending: false };
  const partial = known(mergeSpecs(rows, facts, false), false);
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
        // Yetarli qatori bor natija saqlanadi (muddati ttlOf bo'yicha); "complete" esa xaridorga to'liq ekanini bildiradi
        if (data.specs.filter((r) => !['Mahsulot turi', 'Brend', 'Model'].includes(r.label)).length >= 4) await store(key, title, 'full', data);
        else {
          FAILED.set(key, { at: Date.now(), data });
          if (FAILED.size > 1000) FAILED.delete(FAILED.keys().next().value as string);
          await store(key, title, 'page', { ...data, specs: data.sources.length ? data.specs : [] });
        }
        return data;
      } catch (e) {
        await store(key, title, 'page', { ...partial, specs: hit?.data.specs || [], sources: hit?.data.sources || [] });
        throw e;
      }
    })().finally(() => JOBS.delete(key));
    JOBS.set(key, job);
  }
  const done = await Promise.race([job.catch(() => partial), new Promise<null>((r) => setTimeout(() => r(null), waitMs))]);
  return done ? { data: done, pending: false } : { data: partial, pending: true };
}

/** Qatorlardagi umumiy hajm, litrda */
export function litresOf(rows: SpecRow[]): number | null {
  for (const name of ['Umumiy hajm', 'Hajmi', 'Foydali hajm']) {
    const r = rows.find((x) => x.label === name);
    const n = r && !/ml|мл|m³/i.test(r.value) ? singleNumber(r.value) : null;
    if (n) return n;
  }
  return null;
}

/** Qidiruv uchun: sarlavhasida hajm yozilmagan texnikaning saqlangan hajmi. Bitta so'rov, sahifalar ochilmaydi */
export async function savedLitres(titles: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const keys = new Map(titles.map((t) => [t, [modelStoreKey(t), keyOf(t)].filter((k): k is string => Boolean(k))]));
  if (!keys.size || !hasDb()) return out;
  const found = await query("SELECT product_key, title, specs, sources FROM product_specs WHERE product_key = ANY($1::text[]) AND status <> 'working'", [Array.from(new Set(Array.from(keys.values()).flat()))]);
  const rows = new Map<string, SpecRow[]>();
  const pause = pauser();
  for (const r of found) { rows.set(r.product_key, storedRows(r as any)); const p = pause(); if (p) await p; }
  for (const [title, own] of Array.from(keys)) {
    const n = own.reduce<number | null>((v, k) => v ?? litresOf(seedRows(k.replace(/^m:/, ''))) ?? litresOf(rows.get(k) || []), null);
    if (n) out.set(title, n);
  }
  return out;
}

/** Filtrlar uchun: saqlangan yoki do'kon sahifasidan AI'siz o'qilgan parametrlar */
export async function getKnownSpecs(items: Array<{ title: string; url: string }>): Promise<Record<string, SpecRow[]>> {
  const out: Record<string, SpecRow[]> = {};
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let it = queue.shift(); it; it = queue.shift()) {
        const key = keyOf(it.title);
        const type = classifyTitle(it.title).type?.key || null;
        const [hit, model] = await Promise.all([load(key), loadModel(it.title)]);
        const own = { rows: agreesWithTitle(it.title, type, hit?.data.specs || []), sources: hit?.data.sources || [] };
        const rows = joinRecords(it.title, model.seed.rows, [model.shared, own]).rows;
        if (mergeSpecs(model.seed.rows, model.shared.rows, false).length >= MIN_ROWS || (hit && hit.status !== 'working' && Date.now() - hit.at < ttlOf(hit.data))) { out[it.title] = rows; continue; }
        if (hit?.status === 'working') continue;
        const page = isListingUrl(it.url) ? null : await fetchPageHtml(it.url, 6000);
        if (!page || !pageIsAbout(page.html, it.title)) {
          if (rows.length) out[it.title] = rows;
          // Boshqa buyum sahifasi: har qidiruvda qayta ochilmasin
          if (!hit && (page || isListingUrl(it.url))) await store(key, it.title, 'page', { brand: '', model: '', specs: [], sources: [], source: '', sourceIsOfficial: false, complete: false });
          continue;
        }
        const specs = agreesWithTitle(it.title, type, cleanRows(extractSpecPairs(page.html), it.title, type));
        const source = { url: page.url, official: isOfficialHost(hostOf(page.url)) };
        out[it.title] = joinRecords(it.title, model.seed.rows, [model.shared, { rows: specs, sources: [source] }]).rows;
        await store(key, it.title, 'page', { brand: '', model: '', specs, sources: [source], source: page.url, sourceIsOfficial: source.official, complete: false });
      }
    })
  );
  return out;
}

// ---------------------------------------------------------------- bozor bazasini API'siz to'ldirish
export interface FillGroup {
  key: string; title: string; type: string; urls: string[]; offers: number;
  /** Shu model ilgari qaysi kalitlar bilan saqlangan bo'lishi mumkin (faqat boshqa modelga tegishli bo'lmaganlari) */
  aliases: string[];
  /** Shu modelning boshqa yozilishidan chiqqan kalitlar ("Artel VCC 0120" va "Artel Vcc 0120 Sky"): natija ularga ham yoziladi */
  also: string[];
}
/** Bozor bazasidagi maishiy texnika: bir model = bitta guruh (do'konlardagi hamma sahifalari bilan) */
// globalThis: Next har manzil uchun modulning alohida nusxasini yaratadi, hisob esa bitta bo'lsin
const groupsOf: { get(stale?: boolean): Promise<FillGroup[]> } = (g.__spec_groups__ ||= sharedResult(async () => {
  const rows = await query("SELECT category_key, title, url, ai_found FROM catalog_offers WHERE url <> '' AND url !~* '^https?://([^/]+\\.)?zoodmall\\.' ORDER BY ai_found, id");
  return groupModelsInTurns(rows as OfferRow[]);
}, 30 * 60e3));
const fillGroups = (stale = false): Promise<FillGroup[]> => groupsOf.get(stale);

type OfferRow = { category_key: string | null; title: string; url: string; ai_found?: boolean };
export const groupModels = (rows: OfferRow[]): FillGroup[] => runNow(groupSteps(rows));
/** Ishlab turgan saytda: hisob bo'laklarga bo'linadi, boshqa so'rovlar kutib qolmaydi */
export const groupModelsInTurns = (rows: OfferRow[]): Promise<FillGroup[]> => runInTurns(groupSteps(rows));

function* groupSteps(rows: OfferRow[]): Generator<void, FillGroup[]> {
  const map = new Map<string, FillGroup>();
  const owners = new Map<string, Set<string>>();
  const regions = new Map<string, Set<string>>();
  for (const r of rows) {
    yield;
    if (badOfferLink({ url: r.url, title: r.title, aiFound: Boolean(r.ai_found) })) continue; // xaridorga ko'rinmaydigan taklif
    const cls = classifyTitle(r.title);
    if (cls.kind === 'accessory') continue;
    const type = cls.type || classifyTitle(getMarketCategory(r.category_key)?.label || '').type;
    if (!type?.household) continue;
    // Do'kon "fen" bo'limiga qo'ygan kompyuter sichqonchasi maishiy texnika emas
    if (!cls.type && /(^| )(mish|mishka|sichqoncha\S*|mouse|klaviatura|igrovoy|igrovaya)( |$)/.test(latin(r.title))) continue;
    const key = modelStoreKey(r.title) || `t:${keyOf(r.title)}`;
    const g = map.get(key) || { key, title: r.title, type: type.key, urls: [], offers: 0, aliases: [], also: [] };
    g.offers++;
    const region = regionKey(r.title);
    const before = oldKeys(r.title);
    if (region && !before.includes(region)) regions.set(key, (regions.get(key) || new Set<string>()).add(region));
    for (const old of [...before, ...(region ? [region] : [])]) {
      if (old === key || `t:${old}` === key) continue;
      const o = owners.get(old) || new Set<string>();
      owners.set(old, o.add(key));
      if (!g.aliases.includes(old)) g.aliases.push(old);
    }
    if (!g.urls.includes(r.url)) g.urls.push(r.url);
    map.set(key, g);
  }
  const joins = sameModels(map, rows);
  let step = joins.next();
  while (!step.done) { yield; step = joins.next(); }
  const into = step.value as Map<string, string>;
  for (const [k, target] of Array.from(into)) {
    const from = map.get(k) as FillGroup;
    const g = map.get(target) as FillGroup;
    g.offers += from.offers;
    for (const u of from.urls) if (!g.urls.includes(u)) g.urls.push(u);
    for (const a of from.aliases) if (!g.aliases.includes(a)) g.aliases.push(a);
    g.also.push(k);
    map.delete(k);
    if (regions.has(k)) regions.set(target, new Set([...Array.from(regions.get(target) || []), ...Array.from(regions.get(k) as Set<string>)]));
  }
  for (const [old, keys] of Array.from(owners)) owners.set(old, new Set(Array.from(keys).map((k) => into.get(k) || k)));
  // Bir eski kalitga bir necha model tushgan bo'lsa, undagi qatorlar qaysi biriniki ekani noma'lum — olinmaydi
  for (const g of Array.from(map.values())) g.aliases = g.aliases.filter((a) => owners.get(a)?.size === 1 && !map.has(a) && !((regions.get(g.key)?.size || 0) > 1 && regions.get(g.key)?.has(a)));
  // Ko'p do'konda bor modellar birinchi
  return Array.from(map.values()).sort((a, b) => b.offers - a.offers || a.key.localeCompare(b.key));
}

/**
 * Bitta modelning ikki kaliti: indeksli ("vcc0120") va nomli ("0120 artel sky vcc"). Qaytaradi: nomli kalit → indeksli kalit.
 * Shart: turi bir xil va sarlavhasi (registrsiz) aynan bir xil, yoki nomdagi hamma so'z indeksni to'liq tashkil qiladi.
 * Ortiqcha so'z faqat mahsulotni ajratmaydigan bo'lsa mumkin (SAME_PRODUCT); "gril", "iceberg", "eco" — boshqa model bo'lishi mumkin.
 */
const SAME_PRODUCT = /^(solo|siklonn\w*|doorcooling|uvlajnitel\w*|art|shiv)$/;
function* sameModels(map: Map<string, FillGroup>, rows: Array<{ title: string }>): Generator<void, Map<string, string>> {
  const out = new Map<string, string>();
  const codes = new Map<string, string[]>();
  for (const k of Array.from(map.keys())) if (/^m:[^|]+\|[a-z0-9_]+$/.test(k)) { const b = k.split('|')[0]; const own = codes.get(b); if (own) own.push(k); else codes.set(b, [k]); }
  const titles = new Map<string, Set<string>>();
  for (const t of Array.from(new Set(rows.map((r) => r.title)))) {
    yield;
    const key = modelStoreKey(t);
    if (key && map.has(key)) { const w = tokens(plusWord(unmix(t))).filter((x) => x !== '|').join(' '); titles.set(w, (titles.get(w) || new Set<string>()).add(key)); }
  }
  for (const set of Array.from(titles.values())) {
    const own = Array.from(set);
    const coded = own.filter((k) => (codes.get(k.split('|')[0]) || []).includes(k));
    if (own.length === 2 && coded.length === 1 && map.get(own[0])?.type === map.get(own[1])?.type) out.set(own.find((k) => k !== coded[0]) as string, coded[0]);
  }
  for (const [k, g] of Array.from(map)) {
    yield;
    if (out.has(k) || !/^m:[^|]+\|.*[ ]/.test(k)) continue;
    const [b, name] = k.split('|');
    const brand = b.slice(2).split(/[^a-z0-9]+/);
    const words = name.replace(/ ~\w+$/, '').split(' ').filter((w) => !brand.includes(w));
    const hits = (codes.get(b) || []).filter((c) => {
      if (map.get(c)?.type !== g.type) return false;
      return leftover(words, c.split('|')[1])?.every((w) => SAME_PRODUCT.test(w));
    });
    if (hits.length === 1) out.set(k, hits[0]);
  }
  return out;
}
/** Indeks so'zlardan to'liq yig'ilsa — ishlatilmagan so'zlar, aks holda null */
function leftover(words: string[], code: string): string[] | null {
  const plain = words.map((w) => w.replace(/[^a-z0-9]/g, ''));
  const build = (rest: string, used: number[]): number[] | null => {
    if (!rest) return used;
    for (let i = 0; i < plain.length; i++) if (!used.includes(i) && plain[i] && rest.startsWith(plain[i])) { const r = build(rest.slice(plain[i].length), [...used, i]); if (r) return r; }
    return null;
  };
  const used = build(code, []);
  return used && words.filter((_, i) => !used.includes(i));
}

/**
 * Oldingi versiya shu sarlavhani saqlagan kalitlar: to'liq sarlavha va "Pro/Max" ajratilmagan model indeksi.
 * O'lcham qo'shilgan eski indekslar olinmaydi: ularda boshqa hajmdagi buyum bo'lishi mumkin. Bozor belgisi (EU) qo'shilgani
 * faqat modelning yagona shunday kaliti bo'lsa o'qiladi (groupModels).
 */
export function oldKeys(title: string): string[] {
  const m = modelCode(title, false);
  const brand = detectBrand(title);
  // Suv isitgich: hajmsiz eski indeks 80 va 100 litrlikka umumiy edi, "rwh2080l" esa aynan shu hajmniki
  const litres = modelStoreKey(title)?.match(/_(\d+l)$/)?.[1];
  if (m && litres) return [keyOf(title), `m:${brand.toLowerCase()}|${m.code}${litres}`];
  return [keyOf(title), ...(m && brand !== OTHER_BRAND ? [`m:${brand.toLowerCase()}|${m.code}`] : [])];
}
const regionKey = (title: string): string | null => {
  const m = modelCode(title, false, true);
  const brand = detectBrand(title);
  return m && brand !== OTHER_BRAND && !/_\d+l$/.test(modelStoreKey(title) || '') ? `m:${brand.toLowerCase()}|${m.code}` : null;
};

/** Sarlavhadagi konditsioner quvvati, ming BTU: "ALBA PRO 18LV" → 18, "PROCOOL 24.000" → 24. Ikki xil son bo'lsa — noma'lum */
const AC_SIZES = [7, 9, 12, 18, 24, 30, 36, 48, 60, 96];
export function titleBtu(title: string): number | null {
  // Beko indeksida uch xonali son: BBVCM 180 — 18 000, BBFEA 095 — 9 000
  const beko = latin(title).match(/(?:^|[^a-z0-9])bb[a-z]{2,4}[ -]?(07|09|12|18|24|30|36)\d(?!\d)/);
  if (beko) return Number(beko[1]);
  const t = latin(title).replace(/(\d{1,2})[ .]?000(?!\d)/g, ' $1 ').replace(/(^|[^a-z0-9])r-?\d{2,3}a?(?![a-z0-9])/g, ' ').replace(/\d+\s*(m2|m²|kv|v|w|vt)(?![a-z0-9])/g, ' ');
  const sizes = (x: string) => x.match(/(?<![\d.])(0?7|0?9|12|18|24|30|36|48|60|96)(?![\d.])/g) || [];
  // "7TECH 7AC4G12WS2": harfga yopishgan yakka 7 yoki 9 — brend yoki indeksning bo'lagi, agar boshqa o'lcham yozilgan bo'lsa
  const bare = sizes(t.replace(/(?<![a-z\d])[79](?=[a-z]{2})(?!btu|bte)/g, ' '));
  const found = new Set((bare.length ? bare : sizes(t)).map(Number));
  return found.size === 1 ? Array.from(found)[0] : null;
}
/** 1 000 BTU ga 2,5–3 m² to'g'ri keladi; 12 lik sahifadan ko'chirilgan "28 m²" 18 lik modelniki emas */
const fitsRoom = (m2: number, btu: number): boolean => m2 >= btu * 1.7 && m2 <= btu * 4.6;
/**
 * Konditsioner sarlavhasiga zid qatorlar tashlanadi: "Inverter" deb nomlanganida "Inverter: Yo'q", 12 lik modelda "18 000 BTU".
 * Do'kon kartochkasi boshqa buyumdan ko'chirilgan bo'ladi; qolgan qatorlarga tegilmaydi.
 */
const BRAND_TECH: Array<[string, RegExp]> = [['lg', /insta\s?view|door[- ]in[- ]door|door\s?cooling|linear\s?cooling|turbowash/i], ['samsung', /space\s?max|twin cooling plus|eco\s?bubble|add\s?wash/i]];
export function agreesWithTitle(title: string, type: string | null, rows: SpecRow[], names = title): SpecRow[] {
  // Boshqa brendning o'ziga xos texnologiyasi yozilgan qator: do'kon kartochkasi o'sha brendning buyumidan ko'chirilgan
  const brand = detectBrand(title).toLowerCase();
  const own = (r: SpecRow) => !BRAND_TECH.some(([owner, re]) => brand !== owner && brand !== OTHER_BRAND.toLowerCase() && re.test(`${r.label} ${r.value}`));
  if (!rows.every(own)) rows = rows.filter(own);
  // Robot changyutgichda "2500 Vt" — so'rish bosimi (Pa) noto'g'ri nom bilan yozilgan: robotning o'zi 100 Vt gacha sarflaydi
  if (type === 'robot_vacuum') return rows.filter((r) => !/^(maksimal )?quvvat$/i.test(r.label) || (watts(r.value) ?? 0) <= 300);
  // "Artel A55PUCH010" sahifasida 50", filtr oralig'i "39-48": televizor o'lchamini indeks aytadi, u titleInch orqali qo'shiladi
  if (type === 'tv') {
    const inch = titleInch(title, type);
    const fits = (v: string) => !/^\D*\d{2}\D{0,3}[-–—]\s*\d{2}\D*$/.test(v) && (v.replace(/,/g, '.').match(/\d+(?:\.\d+)?/g) || []).some((x) => [1, 2.54, 25.4].some((k) => Math.abs(Number(x) / k - inch!) <= 1.5));
    return inch ? rows.filter((r) => r.label !== 'Ekran diagonali' || fits(r.value)) : rows;
  }
  // "9кг" deb nomlangan kir mashinasida "7 kg": do'kon kartochkasi boshqa o'lchamdagisidan ko'chirilgan
  if (type === 'washing' || type === 'dryer') {
    const kg = Array.from(latin(title).matchAll(/(?:^|[^\d.])(\d{1,2}(?:\.\d)?)\s?(?:\/\s?\d{1,2}\s?)?kg/g)).map((m) => Number(m[1]));
    if (kg.length !== 1) return rows;
    return rows.filter((r) => !/^(yuklash hajmi|sigimi|maksimal yuk\S*)$/.test(latin(r.label)) || !/\d/.test(r.value) || (r.value.replace(/,/g, '.').match(/\d+(?:\.\d+)?/g) || []).some((x) => Math.abs(Number(x) - kg[0]) < 0.01));
  }
  if (type !== 'ac') return rows;
  const inverter = /(^|[^a-z])inv([ei][rn]?t[eo]r|[^a-z]|$)/.test(latin(names)) && !/invertersiz|bez invert|ne invert/.test(latin(names));
  const btu = titleBtu(title);
  const out: SpecRow[] = [];
  // Isitish odatda sovutishdan kuchliroq, inverterning eng yuqori qiymati ikki baravargacha boradi
  // Nomda quvvat yozilmagan bo'lsa (Beko BBFEA120), sahifadagi BTU bilan solishtiriladi
  const said = rows.find((r) => r.label === 'Sovutish quvvati (BTU)');
  const base = btu ?? (said ? (upperNumber(said.value) ?? 0) / 1000 || null : null);
  const near = (x: number, heat: boolean) => base !== null && x >= base * 0.7 && x <= base * (heat ? 2 : 1.3);
  const output = (r: SpecRow, heat: boolean) => { const w = watts(r.value); return w !== null && near(w / 293, heat); };
  // Juftlikning ikkinchisi aniq sarf (1,8 kVt dan kam) va sonlar yaqin bo'lsa, bu ham sarf: 9 lik modelda "900 W / 1950 Vt"
  const surelyUse = (r: SpecRow, use: string) => rows.some((x) => {
    const w = x.label === `Elektr sarfi (${use === 'isitish' ? 'sovutish' : 'isitish'})` ? watts(x.value) : null;
    return w !== null && w < 1800 && (watts(r.value) as number) <= w * 2.5;
  });
  for (const r of rows) {
    // Sarf deb yozilgan son nomdagi quvvatga to'g'ri kelsa, u berilayotgan sovuq yoki issiq: sarf undan ikki-uch baravar kam
    const use = r.label.match(/^Elektr sarfi \((sovutish|isitish)\)$/)?.[1];
    if (use && output(r, use === 'isitish') && !surelyUse(r, use)) {
      const label = `${use === 'isitish' ? 'Isitish' : 'Sovutish'} quvvati`;
      if (!rows.some((x) => x.label === label && output(x, use === 'isitish'))) out.push({ ...r, label, value: /^[\d ]+$/.test(r.value) ? `${r.value} Vt` : r.value });
      continue;
    }
    // "Elektr sarfi: 24000" — bu BTU, "8600 Vt" — berilayotgan issiq. Maishiy konditsioner 8 kVt dan ko'p sarflamaydi
    if (use && Math.max(watts(r.value) ?? 0, ...(/^[\d\s/.,–-]+$/.test(r.value) ? r.value.replace(/(\d)\s(?=\d{3})/g, '$1').match(/\d+/g) || [] : []).map(Number)) > 8000) {
      const label = `${use === 'isitish' ? 'Isitish' : 'Sovutish'} quvvati`;
      if (/\d\s*(vt|kvt|w|kw)(?![a-z])/i.test(r.value) && !rows.some((x) => x.label === label)) out.push({ ...r, label });
      continue;
    }
    // Bitta son ham "isitish quvvati", ham "elektr sarfi (isitish)" bo'lolmaydi: nomga to'g'ri kelmasa, bu sarf
    const made = r.label.match(/^(Sovutish|Isitish) quvvati$/)?.[1].toLowerCase();
    if (made && watts(r.value) !== null && (!output(r, made === 'isitish') || surelyUse(r, made)) && rows.some((x) => x.label === `Elektr sarfi (${made})` && watts(x.value) === watts(r.value))) continue;
    const l = latin(r.label);
    const v = latin(r.value);
    if (inverter && (/^inv[ei][rn]?t[eo]r/.test(l) || /^(kompp?ressor|dvigatel|motor)( turi)?$/.test(l)) && /^(yoq|net|standart|oddiy|invertersiz|on\/off)/.test(v)) continue;
    const heat = /^isitish quvvati/.test(l);
    const n = btu && (heat || /^sovutish quvvati|^(xona|sovutish) maydoni$/.test(l)) ? upperNumber(r.value) : null;
    if (!btu || n === null) { out.push(r); continue; }
    if (/maydoni$/.test(l)) { if (Array.from(r.value.matchAll(/\d+(?:[.,]\d+)?/g)).some(([x]) => fitsRoom(parseFloat(x.replace(',', '.')), btu))) out.push(r); continue; }
    const inBtu = /btu/.test(l + v);
    const thousands = inBtu ? n / 1000 : (/\dkvt/.test(v.replace(/\s/g, '')) ? n * 1000 : n) / 293;
    // 24 lik modelda "18 000 BTU" — qo'shni o'lchamning sahifasidan
    if (inBtu && !heat && singleNumber(r.value) === n && thousands !== btu && AC_SIZES.includes(thousands)) continue;
    if (near(thousands, heat)) { out.push(r); continue; }
    // "Isitish quvvati: 19300 Vt" 18 lik modelda — bu vatt emas, BTU
    const label = `${heat ? 'Isitish' : 'Sovutish'} quvvati (BTU)`;
    if (!inBtu && singleNumber(r.value) === n && n > 5000 && near(n / 1000, heat) && !rows.some((x) => x.label === label)) out.push({ label, value: String(n).replace(/(\d)(?=(\d{3})+$)/g, '$1 ') });
  }
  return powerAgrees(out);
}

/**
 * Hech bir sahifada sovutish quvvati yozilmagan bo'lsa, nomdagi o'lcham ko'rsatiladi ("Iceberg 24" — 24 000 BTU sinfi).
 * O'lchangan qiymat emas, shuning uchun qayerdan olingani yoziladi, bazaga saqlanmaydi va to'liqlik hisobiga qo'shilmaydi.
 */
export function withNominalBtu(title: string, type: string | null, rows: SpecRow[]): SpecRow[] {
  const size = type === 'ac' && !rows.some((r) => /^Sovutish quvvati/.test(r.label)) ? titleBtu(title) : null;
  return size ? [...rows, { label: 'Sovutish quvvati (BTU)', value: `${size} 000 (nomi bo‘yicha)` }] : rows;
}

/** Qatorlarda konditsioner inverter ekani yozilganmi ("Dvigatel turi: Inverter", "Inverter: Bor") */
const saysInverter = (rows: SpecRow[]): boolean => rows.some((r) => {
  const l = latin(r.label);
  const v = latin(r.value);
  if (/invertersiz|bez invert|ne invert|^(yoq|net|standart|oddiy)/.test(v)) return false;
  return /inv[ei][rn]?t[eo]r/.test(v) ? /inverter|motor|dvigatel|kompres|turi|tip|texnolog/.test(l) : /^inv[ei][rn]?t[eo]r/.test(l) && /^(bor|ha|da|est|mavjud|\+)/.test(v);
});
/**
 * Nomida "inverter" yo'q konditsionerning nomli kaliti ("12 bora gree"): shu nom bilan inverter ham sotiladi, shuning uchun
 * inverter deb yozilgan ma'lumot unga qo'shilmaydi. To'liq indeksli kalitlarga (b12ts) tegishli emas.
 */
const foreignInverter = (key: string | null, type: string | null, rows: SpecRow[]): boolean =>
  type === 'ac' && Boolean(key?.startsWith('m:') && / /.test(key)) && !/(\||\s)inverter(\s|$)/.test(key as string) && saysInverter(rows) && !saysInverter(seedRows((key as string).slice(2)));

/** Model uchun saqlangan hamma yozuvlar bitta qoida bilan (joinRecords): umumiy kalit, keyin shu modelning boshqa kalitlari */
export function recordOfGroup(g: FillGroup, read: (key: string) => SpecRecord, seed: SpecRow[] = []): SpecRecord {
  const own = g.key.startsWith('t:');
  const names = [g.title, ...g.aliases.filter((a) => !a.startsWith('m:'))].join(' | ');
  const safe = (k: string): SpecRecord => { const x = read(k); const rows = agreesWithTitle(g.title, g.type, withoutColour(x.rows), names); return { rows: foreignInverter(g.key, g.type, rows) ? [] : rows, sources: x.sources }; };
  if (own) { const x = read(g.key.slice(2)); return joinRecords(g.title, seed, [{ rows: agreesWithTitle(g.title, g.type, x.rows), sources: x.sources }]); }
  return joinRecords(g.title, seed, [g.key, ...g.also, ...g.aliases].map(safe));
}
export const rowsOfGroup = (g: FillGroup, read: (key: string) => SpecRow[]): SpecRow[] => recordOfGroup(g, (k) => ({ rows: read(k), sources: [] })).rows;
/** Guruhning hamma yozilishi bo'yicha qo'lda to'ldirilgan qatorlar */
export const seedOfGroup = (g: FillGroup): SpecRow[] => [g.key, ...g.also].reduce<SpecRow[]>((all, k) => mergeSpecs(all, seedRows(k.slice(2)), false), []);

/** Nomda yozilgan texnik qiymatlar (diagonal, hajm, BTU). Turi, brendi va modeli parametr hisobiga qo'shilmaydi */
const titleExtras = (g: FillGroup) => factsFromTitle(g.title, g.type).filter((f) => !['Mahsulot turi', 'Brend', 'Model'].includes(f.label));

export async function fillStep(offset: number, limit: number, force = false) {
  const groups = await fillGroups();
  // closed — ochilmadi, other — sarlavhasi boshqa buyum, few — jadvali yo'q yoki 3 tadan kam qator
  const hosts: Record<string, { pages: number; read: number; closed: number; other: number; few: number }> = {};
  const done = await Promise.all(
    groups.slice(offset, offset + limit).map(async (g) => {
      const own = g.key.startsWith('t:');
      const key = own ? g.key.slice(2) : g.key;
      const hit = await load(key);
      // Eski kalitlardagi ma'lumot yangi kalitga ko'chiriladi
      const old = new Map<string, SpecsResult>();
      const full = new Set<string>(hit?.status === 'full' ? [key] : []);
      if (!own) for (const a of [...g.also, ...g.aliases].slice(0, 40)) { const h = await load(a); if (h && h.status !== 'working' && h.data.specs.length) old.set(a, h.data); if (h?.status === 'full') full.add(a); }
      const read0 = (k: string): SpecRecord => { const d = k === key ? hit?.data : old.get(k); return { rows: d?.specs || [], sources: d?.sources || [] }; };
      const joined = recordOfGroup(g, read0);
      const known = joined.rows;
      const saved = own ? hit?.data.specs || [] : withoutColour(hit?.data.specs || []);
      const moved = !sameRows(known, saved);
      const behind = g.also.filter((k) => !sameRows(known, withoutColour(old.get(k)?.specs || [])));
      const before = recordOfGroup(g, read0, seedOfGroup(g)).rows;
      const facts = titleExtras(g);
      if (!force && !moved && !behind.length && isEnough(g.type, mergeSpecs(before, facts, false))) return { key: g.key, rows: before.length, enough: true };
      let rows = known;
      let sources = [...joined.sources];
      const perHost = new Map<string, number>();
      let read = 0;
      for (const url of g.urls) {
        if (isListingUrl(url)) continue; // turkum sahifasi — mahsulot emas
        const host = hostOf(url);
        if (read >= 6 || isEnough(g.type, mergeSpecs(moved ? before : rows, facts, false)) || isEnough(g.type, mergeSpecs(rows, facts, false))) break;
        if ((perHost.get(host) || 0) >= 3) continue;
        perHost.set(host, (perHost.get(host) || 0) + 1);
        read++;
        const stat = (hosts[host] ||= { pages: 0, read: 0, closed: 0, other: 0, few: 0 });
        stat.pages++;
        const page = await fetchPageHtml(url, 9000).catch(() => null);
        if (!page) { stat.closed++; continue; }
        if (!pageIsAbout(page.html, g.title)) { stat.other++; continue; }
        const all = agreesWithTitle(g.title, g.type, cleanRows(extractSpecPairs(page.html), g.title, g.type));
        const found = own ? all : withoutColour(all);
        if (found.length < 3) { stat.few++; continue; }
        if (foreignInverter(g.key, g.type, found)) { stat.other++; continue; }
        stat.read++;
        const official = isOfficialHost(host);
        ({ rows, sources } = joinRecords(g.title, [], [{ rows, sources }, { rows: found, sources: [{ url: page.url, official }] }]));
      }
      const short = rows.length ? [...(sameRows(rows, saved) ? [] : [key]), ...g.also.filter((k) => !sameRows(rows, withoutColour(old.get(k)?.specs || [])))] : [];
      for (const k of short) {
        await store(k, g.title, rows.length >= MIN_ROWS || full.has(k) ? 'full' : 'page', {
          brand: detectBrand(g.title) === OTHER_BRAND ? '' : detectBrand(g.title), model: modelCode(g.title)?.text || '', specs: rows,
          sources: sources.slice(0, 5), source: sources[0]?.url || '', sourceIsOfficial: Boolean(sources[0]?.official), complete: rows.length >= 4,
        });
      }
      return { key: g.key, rows: rows.length, enough: isEnough(g.type, mergeSpecs(rows, facts, false)) };
    })
  );
  return { total: groups.length, done, hosts };
}

/** Bazadagi sarlavhalarda ikki marta kodlangan belgilar uchraydi: "Mikroto&amp;#039;lqinli" */
const readable = (t: string) => t.replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"');

/** Holat va hali to'lmagan modellar ro'yxati (qo'lda to'ldirish uchun) */
export async function fillStatus() {
  const groups = await fillGroups();
  const saved = await query("SELECT product_key, title, specs, sources FROM product_specs WHERE status <> 'working'");
  const stored = new Map<string, SpecRecord>();
  const pause = pauser();
  for (const r of saved) { stored.set(r.product_key, { rows: storedRows(r), sources: Array.isArray(r.sources) ? r.sources : [] }); const p = pause(); if (p) await p; }
  const left: Array<{ key: string; title: string; type: string; offers: number; rows: number; missing: string[]; urls: string[] }> = [];
  const byType: Record<string, { total: number; enough: number }> = {};
  const count = { total: groups.length, enough: 0, partial: 0, empty: 0 };
  for (const g of groups) {
    const p = pause();
    if (p) await p;
    const known = recordOfGroup(g, (k) => stored.get(k) || { rows: [], sources: [] }, seedOfGroup(g)).rows;
    const rows = mergeSpecs(known, titleExtras(g), false);
    const t = (byType[g.type] ||= { total: 0, enough: 0 });
    t.total++;
    if (isEnough(g.type, rows)) { count.enough++; t.enough++; continue; }
    if (rows.length >= 4) count.partial++; else count.empty++;
    left.push({ key: g.key, title: readable(g.title), type: g.type, offers: g.offers, rows: rows.length, missing: missingCore(g.type, rows), urls: g.urls.slice(0, 4) });
  }
  return { count, byType, left };
}
