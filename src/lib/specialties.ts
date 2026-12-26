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
  { key: 'boiler', label: 'Isitish qozonlari (kotyol)', keywords: ['kotyol', 'katyol', 'kotel', 'котел', 'котёл', 'qozon isitish', 'isitish qozon', 'suv isitish qozon', 'gaz qozon', 'boiler'] },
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
  // Elektronika va gadjetlar
  { key: 'smartphone', label: 'Smartfonlar', keywords: ['smartfon', 'smartphone', 'смартфон', 'telefon', 'телефон', 'iphone', 'айфон', 'galaxy', 'redmi', 'poco'] },
  { key: 'laptop', label: 'Noutbuklar', keywords: ['noutbuk', 'ноутбук', 'laptop', 'notebook', 'macbook', 'макбук', 'ultrabuk'] },
  { key: 'computer', label: 'Kompyuter va monobloklar', keywords: ['kompyuter', 'компьютер', 'monoblok', 'моноблок', 'sistemnik', 'системный блок', 'desktop'] },
  { key: 'tablet', label: 'Planshetlar', keywords: ['planshet', 'планшет', 'ipad', 'айпад', 'galaxy tab'] },
  { key: 'watch', label: 'Aqlli soat va fitnes brasletlar', keywords: ['smart soat', 'aqlli soat', 'smartwatch', 'smart watch', 'смарт часы', 'смарт-часы', 'умные часы', 'apple watch', 'fitnes braslet', 'фитнес браслет'] },
  { key: 'headphones', label: 'Quloqchin va kolonkalar', keywords: ['quloqchin', 'naushnik', 'наушник', 'airpods', 'headphone', 'earbuds', 'bluetooth kolonka', 'portativ kolonka', 'портативная колонка', 'speaker', 'saundbar', 'саундбар'] },
  { key: 'console', label: 'O‘yin pristavkalari', keywords: ['pristavka', 'приставк', 'playstation', 'ps5', 'ps4', 'xbox', 'nintendo', 'konsol'] },
  { key: 'monitor', label: 'Monitorlar', keywords: ['monitor', 'монитор'] },
  { key: 'printer', label: 'Printer va MFU', keywords: ['printer', 'принтер', 'mfu', 'мфу', 'skaner', 'сканер'] },
  { key: 'camera', label: 'Foto va videokameralar', keywords: ['fotoapparat', 'фотоаппарат', 'fotokamera', 'фотокамер', 'videokamera', 'видеокамер', 'gopro'] },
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
  // Elektronika brendlari
  { key: 'apple', label: 'Apple', keywords: ['apple', 'iphone', 'айфон', 'ipad', 'macbook', 'airpods', 'эпл'] },
  { key: 'honor', label: 'Honor', keywords: ['honor', 'хонор'] },
  { key: 'huawei', label: 'Huawei', keywords: ['huawei', 'хуавей'] },
  { key: 'tecno', label: 'Tecno', keywords: ['tecno', 'техно'] },
  { key: 'infinix', label: 'Infinix', keywords: ['infinix', 'инфиникс'] },
  { key: 'vivo', label: 'Vivo', keywords: ['vivo', 'виво'] },
  { key: 'oppo', label: 'Oppo', keywords: ['oppo', 'оппо'] },
  { key: 'lenovo', label: 'Lenovo', keywords: ['lenovo', 'леново'] },
  { key: 'hp', label: 'HP', keywords: ['hp', 'hewlett'] },
  { key: 'asus', label: 'Asus', keywords: ['asus', 'асус'] },
  { key: 'acer', label: 'Acer', keywords: ['acer', 'асер'] },
  { key: 'dell', label: 'Dell', keywords: ['dell', 'делл'] },
  { key: 'msi', label: 'MSI', keywords: ['msi'] },
  { key: 'jbl', label: 'JBL', keywords: ['jbl'] },
  { key: 'canon', label: 'Canon', keywords: ['canon', 'кэнон'] },
  { key: 'epson', label: 'Epson', keywords: ['epson', 'эпсон'] },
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
  ['apple', 'smartphone'], ['samsung', 'smartphone'], ['xiaomi', 'smartphone'], ['honor', 'smartphone'], ['tecno', 'smartphone'], ['infinix', 'smartphone'], ['vivo', 'smartphone'], ['oppo', 'smartphone'], ['huawei', 'smartphone'],
  ['lenovo', 'laptop'], ['hp', 'laptop'], ['asus', 'laptop'], ['acer', 'laptop'], ['apple', 'laptop'], ['dell', 'laptop'], ['msi', 'laptop'],
  ['samsung', 'tablet'], ['apple', 'tablet'], ['xiaomi', 'tablet'], ['lenovo', 'tablet'], ['huawei', 'tablet'],
  ['apple', 'watch'], ['samsung', 'watch'], ['xiaomi', 'watch'], ['huawei', 'watch'],
  ['apple', 'headphones'], ['samsung', 'headphones'], ['jbl', 'headphones'], ['sony', 'headphones'], ['xiaomi', 'headphones'],
  ['sony', 'console'],
  ['samsung', 'monitor'], ['lg', 'monitor'], ['asus', 'monitor'], ['xiaomi', 'monitor'],
  ['hp', 'printer'], ['canon', 'printer'], ['epson', 'printer'],
];

/**
 * Texnika guruhlari — xaridor katalogi ham, sotuvchi yo‘nalishlari ham shu bitta ro‘yxatdan tuziladi,
 * shuning uchun xaridor ko‘radigan har bir toifani sotuvchi ham tanlay oladi.
 */
const GROUP_DEFS: Array<{ id: string; title: string; icon: string; keys: string[] }> = [
  { id: 'large', title: 'Yirik maishiy texnika', icon: '🏠', keys: ['fridge', 'freezer', 'washing', 'dryer', 'dishwasher', 'tv'] },
  { id: 'climate', title: 'Iqlim va isitish texnikasi', icon: '🌡️', keys: ['ac', 'heater', 'water_heater', 'boiler', 'fan', 'air_purifier'] },
  { id: 'kitchen_big', title: 'Oshxona: plita va pechlar', icon: '🍳', keys: ['gas_stove', 'electric_stove', 'oven', 'microwave', 'hood'] },
  { id: 'kitchen_small', title: 'Oshxona: kichik texnika', icon: '☕', keys: ['kettle', 'multicooker', 'blender', 'meat_grinder', 'coffee', 'air_fryer', 'toaster', 'water_dispenser'] },
  { id: 'home', title: 'Uy va shaxsiy parvarish', icon: '🧹', keys: ['vacuum', 'robot_vacuum', 'iron', 'hair', 'sewing'] },
  { id: 'electronics', title: 'Elektronika va gadjetlar', icon: '📱', keys: ['smartphone', 'laptop', 'computer', 'tablet', 'watch', 'headphones', 'console', 'monitor', 'printer', 'camera'] },
];

export const BRAND_GROUP = 'Brend bo‘yicha (barcha toifalar)';
export const COMBO_GROUP = 'Faqat ma’lum brend va toifa';
/** Sotuvchi formasidagi bo‘limlar tartibi: avval texnika guruhlari, keyin brendlar */
export const SPECIALTY_GROUPS: Array<{ title: string; icon: string; kind: SpecialtyOption['kind'] }> = [
  ...GROUP_DEFS.map((g) => ({ title: g.title, icon: g.icon, kind: 'category' as const })),
  { title: BRAND_GROUP, icon: '🏷️', kind: 'brand' as const },
  { title: COMBO_GROUP, icon: '🎯', kind: 'combo' as const },
];

function build(): SpecialtyOption[] {
  const out: SpecialtyOption[] = [];
  // Toifalar texnika guruhlari bo‘yicha (guruhga kirmay qolgan toifa bo‘lsa — «Boshqa texnika»)
  const grouped = new Set<string>();
  for (const g of GROUP_DEFS) {
    for (const key of g.keys) {
      const c = CATS.find((x) => x.key === key);
      if (!c) continue;
      grouped.add(key);
      out.push({ id: `cat:${c.key}`, label: c.label, group: g.title, kind: 'category', categoryKeywords: c.keywords });
    }
  }
  for (const c of CATS) {
    if (!grouped.has(c.key)) out.push({ id: `cat:${c.key}`, label: c.label, group: 'Boshqa texnika', kind: 'category', categoryKeywords: c.keywords });
  }
  for (const b of BRANDS) {
    out.push({ id: `brand:${b.key}`, label: `${b.label} — barcha mahsulotlari`, group: BRAND_GROUP, kind: 'brand', brandKeywords: b.keywords });
  }
  for (const [bk, ck] of COMBOS) {
    const b = BRANDS.find((x) => x.key === bk)!;
    const c = CATS.find((x) => x.key === ck)!;
    out.push({
      id: `combo:${bk}:${ck}`,
      label: `${b.label} — ${c.label.toLowerCase()}`,
      group: COMBO_GROUP,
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
  for (const raw of list.slice(0, 250)) {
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
  smartphone: { icon: '📱', query: 'smartfon' },
  laptop: { icon: '💻', query: 'noutbuk' },
  computer: { icon: '🖥️', query: 'kompyuter monoblok' },
  tablet: { icon: '📲', query: 'planshet' },
  watch: { icon: '⌚', query: 'smart soat' },
  headphones: { icon: '🎧', query: 'quloqchin' },
  console: { icon: '🎮', query: 'o‘yin pristavkasi' },
  monitor: { icon: '🖥️', query: 'monitor' },
  printer: { icon: '🖨️', query: 'printer' },
  camera: { icon: '📷', query: 'fotoapparat' },
  water_dispenser: { icon: '🚰', query: 'kuler suv dispenser' },
  sewing: { icon: '🧵', query: 'tikuv mashinasi' },
};

/** Elektronikada brend tugmalari qidiruvga qulay nom bilan chiqadi (masalan "Apple iPhone") */
const BRAND_LABEL_OVERRIDE: Record<string, Record<string, string>> = {
  smartphone: { apple: 'Apple iPhone' },
  laptop: { apple: 'Apple MacBook' },
  tablet: { apple: 'Apple iPad' },
  watch: { apple: 'Apple Watch' },
  headphones: { apple: 'Apple AirPods' },
  console: { sony: 'PlayStation 5' },
};
const EXTRA_BRANDS: Record<string, string[]> = {
  console: ['Xbox', 'Nintendo Switch'],
  watch: ['Amazfit'],
  monitor: ['AOC'],
  printer: ['Pantum'],
  camera: ['Canon', 'Sony', 'GoPro'],
};

/**
 * Maishiy texnika: har toifada O‘zbekiston do‘konlarida haqiqatan sotilayotgan brendlar, ko‘p uchraydigani oldinda.
 * Manba: bazamizdagi takliflar hamda Idea va Texnomart toifa sahifalari (2026-yil dekabr).
 */
const CATALOG_BRANDS: Record<string, string[]> = {
  fridge: ['Artel', 'Samsung', 'LG', 'Shivaki', 'Premier', 'Avalon', 'Haier', 'Ferre', 'Hofmann', 'Kleo', 'Beko', 'Konnen', 'Loretto', 'Hisense', 'Hansa', 'Bosch', 'Goodwell', 'Candy', 'Indesit', 'Gorenje'],
  freezer: ['Shivaki', 'Beko', 'Artel', 'Hofmann', 'Avalon', 'Premier', 'Hisense', 'LG', 'Kleo', 'Huamei'],
  washing: ['LG', 'Artel', 'Samsung', 'Bosch', 'Hisense', 'Shivaki', 'Beko', 'Hofmann', 'Haier', 'Loretto', 'Premier', 'Goodwell', 'Indesit', 'Midea', 'Toshiba', 'Vesta', 'Candy'],
  dryer: ['Bosch', 'Haier', 'LG', 'Midea', 'Hisense', 'Samsung'],
  dishwasher: ['Bosch', 'Midea', '7Tech', 'Ziffler', 'Goodwell', 'Loretto', 'Hansa', 'Samsung', 'Avalon', 'Artel'],
  tv: ['Artel', 'LG', 'Hisense', 'Shivaki', 'Samsung', 'TCL', 'Toshiba', 'Premier', 'Immer', 'Moonx', 'Avalon', 'Haier', 'Sony', 'Xiaomi', 'Hofmann', 'Ssmart', 'Konnen', 'Sonor'],
  ac: ['LG', 'Artel', 'Gree', 'Shivaki', 'Midea', 'Hisense', 'Premier', 'Avalon', 'Hofmann', 'Samsung', 'AUX', 'Haier', 'Beko', 'Bosch', 'Panasonic', 'Sitronic', 'Arctic', 'Loretto'],
  heater: ['Electrolux', 'Artel', 'Premier', 'Shivaki', 'Ferre', 'Ardesto', 'Sirius', 'Rulls', 'Avalon', 'Resanta'],
  water_heater: ['Royal', 'Haier', 'EPA', 'Shivaki', 'Sonor', 'Ecopower', 'Ariston', 'Zermo', 'Arizton', 'Ferre', 'Electrolux', 'Thermex'],
  boiler: ['Navien', 'Warmhaus', 'Casela', 'Welkin', 'Ariston'],
  fan: ['Shivaki', 'Artel', 'Ardesto', 'Emerald', 'Alonsa', 'Avalon', 'Premier', '2E', 'Xiaomi', 'Polaris'],
  air_purifier: ['Xiaomi', 'Philips', 'Artel', 'Polaris', 'Tefal', 'Shivaki', 'Levoit', 'Karcher', 'Premier', 'Avalon', 'Panasonic', 'LG', 'Lamo', 'Vitek', 'Dyson'],
  gas_stove: ['Gefest', 'Shivaki', 'Artel', 'Ferre', 'Vesta', 'Premier', 'Beko', 'Bosch', 'Hofmann', 'Goodwell', 'Hansa', 'Kleo', 'Roffer'],
  electric_stove: ['Premier', 'Artel', 'Hansa', 'Goodwell', 'Haier', 'Ferre', 'Beko', 'Bosch', 'Shivaki', 'Vitech', 'BQ'],
  oven: ['Artel', 'Goodwell', 'Haier', 'Avalon', '7Tech', 'Hansa', 'Ferre', 'Loretto', 'Bosch', 'Immer', 'Gefest', 'Beko', 'Shivaki', 'Itimat', 'Wincler'],
  microwave: ['Artel', 'Samsung', 'LG', 'Premier', 'Shivaki', 'Bosch', 'Goodwell', 'Panasonic', 'Loretto', 'Avalon', 'Konnen', 'Midea', 'Hansa'],
  hood: ['Artel', 'Ferre', 'Vitech', 'Goodwell', 'Hansa', 'Haier', 'Gefest', 'Premier', 'Bosch'],
  kettle: ['Philips', 'Tefal', 'Braun', 'Artel', 'Polaris', 'Bosch', 'Shivaki', 'Kenwood', 'Gorenje', 'DeLonghi', 'Ardesto', 'Avalon', 'BQ', 'Moulinex', 'Goodwell', 'Russell Hobbs', 'Blackton'],
  multicooker: ['Polaris', 'Tefal', 'Moulinex', 'Shivaki', 'Philips', 'Artel', 'Redmond', 'Vitek', 'Xiaomi'],
  blender: ['Braun', 'Bosch', 'Artel', 'Philips', 'Shivaki', 'Moulinex', 'Polaris', 'Nutribullet', 'Avalon', 'Kenwood', 'Xiaomi', 'Tefal', 'Panasonic', 'Gorenje', 'Ardesto', 'Goodwell', 'Vitek', 'Blackton'],
  meat_grinder: ['Bosch', 'Kenwood', 'Shivaki', 'Moulinex', 'Polaris', 'Panasonic', 'Artel', 'BQ', 'Aksion', 'Gorenje', 'Ardesto', 'Goodwell', 'Braun'],
  coffee: ['DeLonghi', 'Bosch', 'Philips', 'Krups', 'Polaris', 'Ardesto', 'Shivaki', 'Avalon', 'Moulinex', 'Braun', 'BQ'],
  air_fryer: ['Xiaomi', 'Tefal', 'Philips', 'Braun', 'Dreame', 'Nutribullet', 'BQ', 'Bosch', 'Sonifer', 'Panasonic', 'Artel', 'Polaris'],
  toaster: ['Bosch', 'Braun', 'Tefal', 'DeLonghi', 'Philips', 'BQ', 'Moulinex', 'Vitek', 'Xiaomi', 'Russell Hobbs', 'Artel', 'Shivaki'],
  water_dispenser: ['Lamo', 'Artel', 'Hofmann', 'Shivaki', 'Goodwell', 'Avalon', 'Loretto', 'Ziffler'],
  vacuum: ['LG', 'Xiaomi', 'Samsung', 'Artel', 'Dreame', 'Philips', 'Tefal', 'Karcher', 'Bosch', 'Polaris', 'Premier', 'Kleo', 'Midea', 'Ferre', 'Ardesto', 'Loretto', 'Avalon'],
  robot_vacuum: ['Xiaomi', 'Dreame', 'Tefal', 'Samsung', 'Karcher', 'LG', 'Trouver', 'Polaris', 'Ardesto', 'Welkin', 'Roborock'],
  iron: ['Tefal', 'Philips', 'Braun', 'Artel', 'Shivaki', 'Panasonic', 'Polaris', 'Blackton', 'BQ', 'Ufesa', 'Loretto', 'Avalon', 'Russell Hobbs'],
  hair: ['Panasonic', 'Philips', 'Dyson', 'Dreame', 'Remington', 'Rowenta', 'Artel', 'Babyliss', 'Polaris', 'Xiaomi', 'Shivaki', 'Tefal'],
  sewing: ['Janome', 'Chayka', 'Veritas', 'Necchi', 'Bernina', 'Jack', 'Bernette'],
};

/** Toifaning brendlari: maishiy texnikada bozor ro‘yxati, elektronikada tayyor juftliklar */
function brandsOf(key: string): string[] {
  return CATALOG_BRANDS[key] || COMBOS.filter(([, ck]) => ck === key).map(([bk]) => BRANDS.find((b) => b.key === bk)!.label);
}

/** Yo‘nalishlar ro‘yxati (CATS/BRANDS/COMBOS) asosida tuzilgan tartibli katalog. */
export const CATALOG_TREE: CatalogGroup[] = GROUP_DEFS.map((g) => ({
  id: g.id,
  title: g.title,
  icon: g.icon,
  items: g.keys.map((k) => {
    const c = CATS.find((x) => x.key === k)!;
    const brands = [
      ...(CATALOG_BRANDS[k] || COMBOS.filter(([, ck]) => ck === k).map(([bk]) => BRAND_LABEL_OVERRIDE[k]?.[bk] || BRANDS.find((b) => b.key === bk)!.label)),
      ...(EXTRA_BRANDS[k] || []),
    ];
    return { key: k, label: c.label, icon: CAT_META[k]?.icon || '📦', query: CAT_META[k]?.query || c.label, brands };
  }),
}));

/* ------------------------------------------------------------------ */
/* Bozor bazasi (katalog) yig'uvchisi uchun: toifalar va ularning ma'lum brendlari */
/* ------------------------------------------------------------------ */

export interface MarketCategory {
  key: string;
  label: string;
  /** do'kon qidiruviga yuboriladigan so'z */
  query: string;
  keywords: string[];
  /** shu toifada bozorda uchrashi ma'lum brendlar (AI yig'uvchi yana qo'shadi) */
  brands: string[];
}

export const MARKET_CATEGORIES: MarketCategory[] = CATS.map((c) => ({
  key: c.key,
  label: c.label,
  query: CAT_META[c.key]?.query || c.label,
  keywords: c.keywords,
  brands: brandsOf(c.key),
}));

export function getMarketCategory(key: string): MarketCategory | undefined {
  return MARKET_CATEGORIES.find((c) => c.key === key);
}

/** Matn qaysi texnika toifasiga tegishli (kalit so'zlar bo'yicha; topilmasa null) */
export function detectMarketCategory(text: string): MarketCategory | null {
  const t = normalizeText(text);
  // Aniqroq (uzunroq kalitli) toifa ustun: "robot changyutkich" oddiy "changyutkich"dan oldin tekshiriladi
  let best: { c: MarketCategory; len: number } | null = null;
  for (const c of MARKET_CATEGORIES) {
    for (const k of c.keywords) {
      if (hasKeyword(t, [k]) && (!best || k.length > best.len)) best = { c, len: k.length };
    }
  }
  return best ? best.c : null;
}
