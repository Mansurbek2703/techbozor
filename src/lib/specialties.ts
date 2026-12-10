/**
 * Sotuvchi yo‘nalishlari: sotuvchi tovar qo‘shmaydi, faqat qaysi turdagi talablarni qabul qilishini belgilaydi.
 * Har bir talab (mahsulot nomi + tavsif) shu yo‘nalishlar bilan solishtiriladi va faqat mos sotuvchilarga yuboriladi.
 *
 * Yo‘nalish turlari:
 *   - toifa (kind 'category'): masalan "Konditsionerlar" — shu toifadagi barcha brendlar
 *   - brend (kind 'brand'):    masalan "Artel mahsulotlari" — shu brendning barcha toifalari
 *   - brend + toifa ('combo'): masalan "LG televizorlari"
 *   - erkin ('custom'):        sotuvchi o‘zi yozgan yo‘nalish (kalit so‘zlar bo‘yicha moslanadi)
 */

export interface SpecialtyOption {
  id: string;
  label: string;
  group: string;
  kind: 'category' | 'brand' | 'combo';
  /** toifa kalit so‘zlari (lotin/kirill, kichik harfda) */
  categoryKeywords?: string[];
  /** brend kalit so‘zlari */
  brandKeywords?: string[];
}

interface CatDef { key: string; label: string; keywords: string[] }
interface BrandDef { key: string; label: string; keywords: string[] }

const CATS: CatDef[] = [
  { key: 'tv', label: 'Televizorlar', keywords: ['televizor', 'tv', 'телевизор', 'smart tv', 'qled', 'oled'] },
  { key: 'fridge', label: 'Muzlatgichlar', keywords: ['muzlatgich', 'sovutgich', 'sovutkich', 'холодильник', 'fridge', 'refrigerator'] },
  { key: 'freezer', label: 'Muzlatkich kameralar (freezer)', keywords: ['freezer', 'морозильн', 'muzlatkich kamera', 'morozilnik'] },
  { key: 'washing', label: 'Kir yuvish mashinalari', keywords: ['kir yuvish', 'стиральн', 'washing', 'kir mashina'] },
  { key: 'dryer', label: 'Kir quritish mashinalari', keywords: ['quritish mashina', 'сушильн', 'dryer'] },
  { key: 'ac', label: 'Konditsionerlar', keywords: ['konditsioner', 'kondisioner', 'кондиционер', 'split', 'air conditioner'] },
  { key: 'vacuum', label: 'Changyutkichlar', keywords: ['changyutkich', 'chang yutkich', 'пылесос', 'vacuum'] },
  { key: 'robot_vacuum', label: 'Robot changyutkichlar', keywords: ['robot changyutkich', 'робот-пылесос', 'робот пылесос', 'robot vacuum'] },
  { key: 'gas_stove', label: 'Gaz plitalar', keywords: ['gaz plita', 'газовая плита', 'gazplita', 'gas stove'] },
  { key: 'electric_stove', label: 'Elektr plitalar va varochnik', keywords: ['elektr plita', 'электроплита', 'варочн', 'induksion', 'индукцион', 'cooktop'] },
  { key: 'oven', label: 'Duxovkalar', keywords: ['duxovka', 'духов', 'oven'] },
  { key: 'microwave', label: 'Mikroto‘lqinli pechlar', keywords: ['mikroto‘lqin', "mikroto'lqin", 'mikrotolqin', 'микроволнов', 'микроволновка', 'microwave'] },
  { key: 'dishwasher', label: 'Idish yuvish mashinalari', keywords: ['idish yuvish', 'посудомоечн', 'dishwasher'] },
  { key: 'hood', label: 'Oshxona so‘rg‘ichlari (vytyajka)', keywords: ['vytyajka', 'вытяжк', 'so‘rg‘ich', "so'rg'ich", 'hood'] },
  { key: 'water_heater', label: 'Suv isitgichlar (kolonka, boyler)', keywords: ['suv isitgich', 'boyler', 'kolonka', 'водонагреват', 'бойлер', 'колонк', 'water heater'] },
  { key: 'heater', label: 'Isitgichlar va pechkalar', keywords: ['isitgich', 'obogrevatel', 'обогреват', 'radiator', 'радиатор', 'pechka', 'heater', 'konvektor'] },
  { key: 'boiler', label: 'Isitish qozonlari (kotyol)', keywords: ['kotyol', 'котел', 'котёл', 'qozon isitish', 'boiler'] },
  { key: 'fan', label: 'Ventilyatorlar', keywords: ['ventilyator', 'вентилятор', 'fan'] },
  { key: 'air_purifier', label: 'Havo tozalagich va namlagichlar', keywords: ['havo tozalagich', 'namlagich', 'очиститель воздуха', 'увлажнит', 'purifier', 'humidifier'] },
  { key: 'kettle', label: 'Elektr choynaklar', keywords: ['choynak', 'чайник', 'kettle'] },
  { key: 'multicooker', label: 'Multivarkalar', keywords: ['multivarka', 'мультиварк', 'multicooker'] },
  { key: 'blender', label: 'Blender va mikserlar', keywords: ['blender', 'блендер', 'mikser', 'миксер'] },
  { key: 'meat_grinder', label: 'Go‘sht maydalagichlar', keywords: ['go‘sht maydalagich', "go'sht maydalagich", 'myasorubka', 'мясорубк'] },
  { key: 'coffee', label: 'Qahva mashinalari', keywords: ['qahva', 'kofe', 'кофемашин', 'кофеварк', 'coffee'] },
  { key: 'iron', label: 'Dazmollar', keywords: ['dazmol', 'утюг', 'iron', 'otparivatel', 'отпариват'] },
  { key: 'air_fryer', label: 'Aerogril va frityurnitsa', keywords: ['aerogril', 'аэрогрил', 'air fryer', 'fritur', 'фритюр'] },
  { key: 'toaster', label: 'Toster va sendvichnitsa', keywords: ['toster', 'тостер', 'sendvich', 'сэндвич'] },
  { key: 'hair', label: 'Fen, ustara va go‘zallik texnikasi', keywords: ['fen', 'фен', 'ustara', 'бритв', 'trimmer', 'триммер', 'epilyator', 'эпилятор'] },
  { key: 'water_dispenser', label: 'Suv dispenserlari (kuler)', keywords: ['kuler', 'кулер', 'dispenser', 'диспенсер'] },
  { key: 'sewing', label: 'Tikuv mashinalari', keywords: ['tikuv mashina', 'швейн', 'sewing'] },
];

const BRANDS: BrandDef[] = [
  { key: 'artel', label: 'Artel', keywords: ['artel', 'артель'] },
  { key: 'samsung', label: 'Samsung', keywords: ['samsung', 'самсунг'] },
  { key: 'lg', label: 'LG', keywords: ['lg'] },
  { key: 'shivaki', label: 'Shivaki', keywords: ['shivaki', 'шиваки'] },
  { key: 'hofmann', label: 'Hofmann', keywords: ['hofmann', 'хофман'] },
  { key: 'avalon', label: 'Avalon', keywords: ['avalon', 'авалон'] },
  { key: 'midea', label: 'Midea', keywords: ['midea', 'мидеа'] },
  { key: 'gree', label: 'Gree', keywords: ['gree', 'грии'] },
  { key: 'haier', label: 'Haier', keywords: ['haier', 'хайер'] },
  { key: 'beko', label: 'Beko', keywords: ['beko', 'беко'] },
  { key: 'bosch', label: 'Bosch', keywords: ['bosch', 'бош'] },
  { key: 'xiaomi', label: 'Xiaomi', keywords: ['xiaomi', 'сяоми', 'ксиаоми'] },
  { key: 'tcl', label: 'TCL', keywords: ['tcl'] },
  { key: 'hisense', label: 'Hisense', keywords: ['hisense', 'хайсенс'] },
  { key: 'philips', label: 'Philips', keywords: ['philips', 'филипс'] },
  { key: 'tefal', label: 'Tefal', keywords: ['tefal', 'тефаль'] },
  { key: 'indesit', label: 'Indesit', keywords: ['indesit', 'индезит'] },
  { key: 'sony', label: 'Sony', keywords: ['sony', 'сони'] },
  { key: 'immer', label: 'Immer', keywords: ['immer', 'иммер'] },
  { key: 'royal', label: 'Royal', keywords: ['royal', 'роял'] },
  { key: 'goodwell', label: 'Goodwell', keywords: ['goodwell', 'гудвел'] },
  { key: 'ferre', label: 'Ferre', keywords: ['ferre', 'ферре'] },
  { key: 'vesta', label: 'Vesta', keywords: ['vesta', 'веста'] },
  { key: 'electrolux', label: 'Electrolux', keywords: ['electrolux', 'электролюкс'] },
];

/** Brend + toifa juftliklari (bozorda eng ko‘p uchraydiganlari) */
const COMBOS: Array<[string, string]> = [
  ['lg', 'tv'], ['samsung', 'tv'], ['artel', 'tv'], ['shivaki', 'tv'], ['hofmann', 'tv'], ['tcl', 'tv'], ['hisense', 'tv'], ['xiaomi', 'tv'], ['sony', 'tv'], ['immer', 'tv'],
  ['artel', 'fridge'], ['samsung', 'fridge'], ['lg', 'fridge'], ['shivaki', 'fridge'], ['hofmann', 'fridge'], ['beko', 'fridge'], ['avalon', 'fridge'], ['haier', 'fridge'],
  ['artel', 'washing'], ['samsung', 'washing'], ['lg', 'washing'], ['beko', 'washing'], ['hofmann', 'washing'], ['indesit', 'washing'], ['bosch', 'washing'],
  ['artel', 'ac'], ['gree', 'ac'], ['midea', 'ac'], ['samsung', 'ac'], ['lg', 'ac'], ['shivaki', 'ac'], ['hofmann', 'ac'], ['haier', 'ac'], ['royal', 'ac'],
  ['artel', 'gas_stove'], ['hofmann', 'gas_stove'], ['beko', 'gas_stove'], ['vesta', 'gas_stove'], ['ferre', 'gas_stove'],
  ['artel', 'vacuum'], ['samsung', 'vacuum'], ['lg', 'vacuum'], ['xiaomi', 'vacuum'], ['philips', 'vacuum'],
  ['xiaomi', 'robot_vacuum'], ['samsung', 'robot_vacuum'],
  ['artel', 'microwave'], ['samsung', 'microwave'], ['lg', 'microwave'], ['midea', 'microwave'],
  ['artel', 'water_heater'], ['ferre', 'water_heater'], ['electrolux', 'water_heater'],
  ['tefal', 'iron'], ['philips', 'iron'], ['tefal', 'multicooker'], ['philips', 'kettle'], ['bosch', 'dishwasher'], ['midea', 'dishwasher'],
];

function build(): SpecialtyOption[] {
  const out: SpecialtyOption[] = [];
  for (const c of CATS) {
    out.push({ id: `cat:${c.key}`, label: c.label, group: 'Toifa bo‘yicha (barcha brendlar)', kind: 'category', categoryKeywords: c.keywords });
  }
  for (const b of BRANDS) {
    out.push({ id: `brand:${b.key}`, label: `${b.label} — barcha mahsulotlari`, group: 'Brend bo‘yicha (barcha toifalar)', kind: 'brand', brandKeywords: b.keywords });
  }
  for (const [bk, ck] of COMBOS) {
    const b = BRANDS.find((x) => x.key === bk)!;
    const c = CATS.find((x) => x.key === ck)!;
    out.push({
      id: `combo:${bk}:${ck}`,
      label: `${b.label} — ${c.label.toLowerCase()}`,
      group: 'Faqat ma’lum brend va toifa',
      kind: 'combo',
      brandKeywords: b.keywords,
      categoryKeywords: c.keywords,
    });
  }
  return out;
}

export const SPECIALTY_OPTIONS: SpecialtyOption[] = build();
const BY_ID = new Map(SPECIALTY_OPTIONS.map((o) => [o.id, o]));

export function getSpecialtyById(id: string): SpecialtyOption | undefined {
  return BY_ID.get(id);
}

/** Sotuvchi o‘zi qo‘shgan yo‘nalish: "custom:<matn>" */
export function makeCustomSpecialty(text: string): string | null {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return clean.length >= 2 ? `custom:${clean}` : null;
}

export function specialtyLabel(id: string): string {
  if (id.startsWith('custom:')) return id.slice(7);
  return BY_ID.get(id)?.label || id;
}

export function normalizeText(s: string): string {
  return ` ${String(s || '')
    .toLowerCase()
    .replace(/[ʻʼ’‘`']/g, '‘')
    .replace(/[^a-z0-9а-яёўқғҳ‘ -]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

function hasKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((k) => {
    const kw = normalizeText(k).trim();
    if (!kw) return false;
    // Qisqa kalitlar (tv, lg) faqat butun so‘z sifatida; uzunlari so‘z boshidan
    if (kw.length <= 3) return text.includes(` ${kw} `);
    return text.includes(` ${kw}`);
  });
}

/** Talab matni bitta yo‘nalishga mosmi */
export function specialtyMatches(id: string, requestText: string): boolean {
  const text = normalizeText(requestText);
  if (id.startsWith('custom:')) {
    const words = normalizeText(id.slice(7)).trim().split(' ').filter((w) => w.length >= 3);
    // Erkin yo‘nalish: kamida bitta muhim so‘z (3+ harf) talab matnida bo‘lsa mos
    return words.length > 0 && words.some((w) => text.includes(` ${w.slice(0, Math.max(3, w.length - 2))}`));
  }
  const o = BY_ID.get(id);
  if (!o) return false;
  const catOk = !o.categoryKeywords || hasKeyword(text, o.categoryKeywords);
  const brandOk = !o.brandKeywords || hasKeyword(text, o.brandKeywords);
  return catOk && brandOk;
}

/** Sotuvchining birorta yo‘nalishi talabga mos kelsa true. Yo‘nalishi yo‘q sotuvchiga talab bormaydi. */
export function sellerMatchesRequestText(specialties: string[], requestText: string): boolean {
  if (!Array.isArray(specialties) || specialties.length === 0) return false;
  return specialties.some((s) => specialtyMatches(s, requestText));
}

export function sanitizeSpecialties(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const raw of list.slice(0, 120)) {
    const s = String(raw || '');
    if (BY_ID.has(s)) out.add(s);
    else if (s.startsWith('custom:')) {
      const c = makeCustomSpecialty(s.slice(7));
      if (c) out.add(c);
    }
  }
  return Array.from(out);
}

/* ------------------------------------------------------------------ */
/* Katalog daraxti: xaridor uchun tartibli toifalar va brendlar        */
/* ------------------------------------------------------------------ */

export interface CatalogItem {
  key: string;
  label: string;
  icon: string;
  /** qidiruvga yuboriladigan so‘z */
  query: string;
  /** shu toifada ko‘p uchraydigan brendlar */
  brands: string[];
}
export interface CatalogGroup { id: string; title: string; icon: string; items: CatalogItem[] }

const CAT_META: Record<string, { icon: string; query: string }> = {
  tv: { icon: '📺', query: 'televizor' },
  fridge: { icon: '🧊', query: 'muzlatgich' },
  freezer: { icon: '❄️', query: 'muzlatkich kamera' },
  washing: { icon: '🧺', query: 'kir yuvish mashinasi' },
  dryer: { icon: '🌬️', query: 'kir quritish mashinasi' },
  ac: { icon: '❄️', query: 'konditsioner' },
  vacuum: { icon: '🧹', query: 'changyutkich' },
  robot_vacuum: { icon: '🤖', query: 'robot changyutkich' },
  gas_stove: { icon: '🔥', query: 'gaz plita' },
  electric_stove: { icon: '🍳', query: 'elektr plita' },
  oven: { icon: '🥧', query: 'duxovka' },
  microwave: { icon: '📦', query: 'mikroto‘lqinli pech' },
  dishwasher: { icon: '🍽️', query: 'idish yuvish mashinasi' },
  hood: { icon: '💨', query: 'oshxona vytyajka' },
  water_heater: { icon: '🚿', query: 'suv isitgich' },
  heater: { icon: '♨️', query: 'isitgich' },
  boiler: { icon: '🏠', query: 'isitish qozoni kotyol' },
  fan: { icon: '🌀', query: 'ventilyator' },
  air_purifier: { icon: '🍃', query: 'havo tozalagich' },
  kettle: { icon: '🫖', query: 'elektr choynak' },
  multicooker: { icon: '🍲', query: 'multivarka' },
  blender: { icon: '🥤', query: 'blender' },
  meat_grinder: { icon: '🥩', query: 'go‘sht maydalagich' },
  coffee: { icon: '☕', query: 'qahva mashinasi' },
  iron: { icon: '👔', query: 'dazmol' },
  air_fryer: { icon: '🍟', query: 'aerogril' },
  toaster: { icon: '🍞', query: 'toster' },
  hair: { icon: '💇', query: 'fen' },
  water_dispenser: { icon: '🚰', query: 'kuler suv dispenser' },
  sewing: { icon: '🧵', query: 'tikuv mashinasi' },
};

const GROUP_DEFS: Array<{ id: string; title: string; icon: string; keys: string[] }> = [
  { id: 'large', title: 'Yirik maishiy texnika', icon: '🏠', keys: ['fridge', 'freezer', 'washing', 'dryer', 'dishwasher', 'tv'] },
  { id: 'climate', title: 'Iqlim va isitish texnikasi', icon: '🌡️', keys: ['ac', 'heater', 'water_heater', 'boiler', 'fan', 'air_purifier'] },
  { id: 'kitchen_big', title: 'Oshxona: plita va pechlar', icon: '🍳', keys: ['gas_stove', 'electric_stove', 'oven', 'microwave', 'hood'] },
  { id: 'kitchen_small', title: 'Oshxona: kichik texnika', icon: '☕', keys: ['kettle', 'multicooker', 'blender', 'meat_grinder', 'coffee', 'air_fryer', 'toaster', 'water_dispenser'] },
  { id: 'home', title: 'Uy va shaxsiy parvarish', icon: '🧹', keys: ['vacuum', 'robot_vacuum', 'iron', 'hair', 'sewing'] },
];

const ELECTRONICS: CatalogItem[] = [
  { key: 'smartphone', label: 'Smartfonlar', icon: '📱', query: 'smartfon', brands: ['Samsung', 'Apple iPhone', 'Xiaomi', 'Honor', 'Tecno', 'Infinix', 'Vivo', 'Oppo'] },
  { key: 'laptop', label: 'Noutbuklar', icon: '💻', query: 'noutbuk', brands: ['Lenovo', 'HP', 'Asus', 'Acer', 'Apple MacBook', 'Dell', 'MSI'] },
  { key: 'tablet', label: 'Planshetlar', icon: '📲', query: 'planshet', brands: ['Samsung', 'Apple iPad', 'Xiaomi', 'Lenovo', 'Huawei'] },
  { key: 'watch', label: 'Aqlli soatlar', icon: '⌚', query: 'smart soat', brands: ['Apple Watch', 'Samsung', 'Xiaomi', 'Huawei', 'Amazfit'] },
  { key: 'headphones', label: 'Quloqchinlar', icon: '🎧', query: 'quloqchin', brands: ['Apple AirPods', 'Samsung', 'JBL', 'Sony', 'Xiaomi'] },
  { key: 'console', label: 'O‘yin pristavkalari', icon: '🎮', query: 'o‘yin pristavkasi', brands: ['PlayStation 5', 'Xbox', 'Nintendo Switch'] },
  { key: 'monitor', label: 'Monitorlar', icon: '🖥️', query: 'monitor', brands: ['Samsung', 'LG', 'Asus', 'AOC', 'Xiaomi'] },
  { key: 'printer', label: 'Printerlar', icon: '🖨️', query: 'printer', brands: ['HP', 'Canon', 'Epson', 'Pantum'] },
];

/** Yo‘nalishlar ro‘yxati (CATS/BRANDS/COMBOS) asosida tuzilgan tartibli katalog. */
export const CATALOG_TREE: CatalogGroup[] = [
  ...GROUP_DEFS.map((g) => ({
    id: g.id,
    title: g.title,
    icon: g.icon,
    items: g.keys.map((k) => {
      const c = CATS.find((x) => x.key === k)!;
      const brands = COMBOS.filter(([, ck]) => ck === k).map(([bk]) => BRANDS.find((b) => b.key === bk)!.label);
      return { key: k, label: c.label, icon: CAT_META[k]?.icon || '📦', query: CAT_META[k]?.query || c.label, brands };
    }),
  })),
  { id: 'electronics', title: 'Elektronika va gadjetlar', icon: '📱', items: ELECTRONICS },
];
