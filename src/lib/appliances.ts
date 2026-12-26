/**
 * Texnika turlari lug'ati. Uch vazifa:
 *   1) correctQuery   — "muzlagich" → "muzlatgich" (imlo xatosi AI'siz, darhol tuzatiladi)
 *   2) classifyTitle  — sarlavha texnikaning O'ZImi yoki u UCHUN narsami (tozalagich, polka, g'ilof…)
 *   3) canAskCheaper  — «Yanada arzonroq olish» faqat platforma shug'ullanadigan texnikada chiqadi
 */
import { memoText } from './chunked';
import { editDistance, latin, phonetic, tokens } from './text-normalize';

export interface ApplianceType {
  key: string;
  /** Xaridorga ko'rinadigan nom */
  label: string;
  /** Do'kon qidiruvi uchun kanonik so'zlar */
  uz: string;
  ru: string;
  household: boolean;
  /** Yangi mahsulot bozorda bundan arzon bo'lmaydi (so'm) — ehtiyot qism va kimyo shu yerda ushlanadi */
  minPrice: number;
  /** So'z boshlari ketma-ketligi; oxiridagi $ — so'z aynan teng bo'lishi kerak */
  patterns: string[];
  /** Shu so'z uchrasa — bu tur emas (masalan "konditsioner" kir uchun yumshatgich) */
  notIf?: RegExp;
}

const T = (key: string, label: string, uz: string, ru: string, minPrice: number, patterns: string[], notIf?: RegExp, household = true): ApplianceType =>
  ({ key, label, uz, ru, minPrice, patterns, notIf, household });

export const APPLIANCES: ApplianceType[] = [
  T('fridge', 'Muzlatgich', 'muzlatgich', 'холодильник', 900_000,
    ['muzlatgich', 'muzlatkich', 'sovutgich', 'sovutkich', 'sovitgich', 'xolodilnik', 'holodilnik', 'refrigerator', 'fridge', 'side by side'], /\b(pro(ts|s)essor|noutbuk|avto|kosmetik)/),
  T('freezer', 'Muzlatkich kamera', 'muzlatkich kamera', 'морозильник', 900_000,
    ['muzlatkich kamera', 'muzlatgich kamera', 'muzlatish kamera', 'morozilnik', 'morozilka', 'morozilnaya', 'morozilniy', 'freezer', 'lar morozil', 'lar muzlatgich', 'lar muzlatkich']),
  T('washing', 'Kir yuvish mashinasi', 'kir yuvish mashinasi', 'стиральная машина', 500_000,
    ['kir yuvish', 'kir yuvadigan', 'kir mashina', 'stiraln', 'stiralka', 'washing machine'], /\b(poroshok|poroshki|kukun|persil|ariel)/),
  T('dryer', 'Kir quritish mashinasi', 'kir quritish mashinasi', 'сушильная машина', 1_500_000,
    ['kir quritish', 'quritish mashina', 'sushilnaya mashina', 'sushilniy avtomat', 'tumble dryer']),
  T('dishwasher', 'Idish yuvish mashinasi', 'idish yuvish mashinasi', 'посудомоечная машина', 1_500_000,
    ['idish yuvish', 'idish yuvadigan', 'posudomoech', 'posudomoyk', 'dishwasher']),
  T('tv', 'Televizor', 'televizor', 'телевизор', 500_000,
    ['televizor', 'tv$', 'televisor', 'smarttv', 'redmi tv', 'qled', 'oled'], /\b(monitor|smartfon|noutbuk|noutbook|box|boks|quti\w*|moslama\w*|ushlagich\w*|pristavka\w*|tyuner|stick|tumba\w*)\b/),
  T('ac', 'Konditsioner', 'konditsioner', 'кондиционер', 1_500_000,
    ['konditsioner', 'kondisioner', 'konditsaner', 'split sistem', 'split tizim', 'multi split', 'air conditioner'],
    /\b(bel[iy]?(?:yo|ya|ye|yu|yom)\b|volos|soch|lenor|vernel|opolask|kir uchun|kir yuvish uchun|avtomobil|shampun)/),
  T('heater', 'Isitgich', 'isitgich', 'обогреватель', 60_000,
    ['isitgich', 'obogrevatel', 'konvektor', 'teplovaya pushka', 'issiqlik pushka', 'teploventilyator', 'moyli radiator', 'maslyaniy radiator', 'elektrokamin', 'pechka', 'heater$'], /\b(avto|sidene|orindiq)/),
  T('water_heater', 'Suv isitgich', 'suv isitgich', 'водонагреватель', 200_000,
    ['suv isitgich', 'suv isitish', 'vodonagrevatel', 'boyler', 'gaz kolonka', 'gazovaya kolonka', 'gazovie kolonki', 'kolonka gazov', 'water heater']),
  T('boiler', 'Isitish qozoni', 'isitish qozoni', 'котел отопления', 1_000_000,
    // "suv isitish qozoni" — kotyol; undan qisqa "suv isitish" suv isitgichga tegishli, shuning uchun uzun yozilishlari shu yerda
    ['kotyol', 'kotel', 'katyol', 'katel', 'isitish qozon', 'isitish qazon', 'suv isitish qozon', 'suv isitish qazon', 'suv isitish kot', 'suv isitish kat', 'suv qozon', 'suv isitadigan qozon',
      'isitadigan qozon', 'isitgich qozon', 'suv isitgich qozon', 'gaz qozon', 'gazli qozon', 'gazoviy kotel']),
  T('fan', 'Ventilyator', 'ventilyator', 'вентилятор', 40_000, ['ventilyator', 'ventilator', 'fan$'], /\b(pro(ts|s)essor|korpus|cpu|avto|rgb)|gilofli|argb|geympad|2e gaming/),
  T('air_purifier', 'Havo tozalagich va namlagich', 'havo tozalagich', 'очиститель воздуха', 80_000,
    ['havo tozalagich', 'havo namlagich', 'namlagich', 'ochistitel vozdux', 'vozduxoochistitel', 'uvlajnitel', 'osushitel vozdux', 'moyka vozdux', 'air purifier', 'humidifier']),
  T('gas_stove', 'Gaz plita', 'gaz plita', 'газовая плита', 200_000,
    ['gaz plita', 'gazplita', 'gazovaya plita', 'gazovie pliti', 'plita gaz', 'gazoelektr', 'gaz pech']),
  T('electric_stove', 'Elektr plita', 'elektr plita', 'электрическая плита', 80_000,
    ['elektr plit', 'elektroplit', 'elektricheskaya plit', 'plita elektr', 'plitka elektr', 'induksion plit', 'induksionnaya plit', 'plita induksion']),
  T('hob', 'Pishirish paneli', 'pishirish paneli', 'варочная панель', 400_000,
    ['varochn', 'pishirish panel', 'gazovaya varochn', 'elektricheskaya varochn', 'induksionnaya varochn', 'gaz panel', 'cooktop']),
  T('stove', 'Plita', 'plita', 'плита', 200_000, ['plita', 'kuxonnaya plita'], /\b(osb|gips|beton|dsp|mdf|pvx|penoplast|mineral|asbest|trotuar)/),
  T('oven', 'Duxovka', 'duxovka', 'духовой шкаф', 250_000,
    ['duxovka', 'duxovoy', 'duxovie', 'mini pech', 'minipech', 'elektr pech', 'elektropech', 'oven$']),
  T('microwave', 'Mikroto‘lqinli pech', 'mikroto‘lqinli pech', 'микроволновая печь', 350_000,
    ['mikrotolqin', 'mikro tolqin', 'mikrovolnov', 'svch', 'microwave']),
  T('hood', 'Oshxona so‘rg‘ichi', 'oshxona vytyajka', 'вытяжка кухонная', 250_000,
    ['vityajka', 'vytyajka', 'vityajk', 'oshxona sorgich', 'havo sorgich', 'oshxona vit', 'oshxona vyt', 'kuxonnaya vityajk', 'hood$']),
  T('kettle', 'Elektr choynak', 'elektr choynak', 'электрочайник', 50_000,
    ['elektr choynak', 'elektrochaynik', 'elektricheskiy chaynik', 'termopot', 'choynak', 'chaynik', 'kettle'], /\b(chinni|farfor|zavaroch|emal|svist|piyola|serviz|damlash|gaz uchun)|^(?!.*(elektr|termopot)).*\b(zavark|french press|porsh|bez krishk|obemom \d+ ml|\d+ ?ml$|kukmara|vicalina|ardesto ar\d)/),
  T('multicooker', 'Multivarka', 'multivarka', 'мультиварка', 150_000, ['multivark', 'multicooker', 'risovark', 'guruch pishirgich', 'elektr skorovark']),
  T('blender', 'Blender va mikser', 'blender', 'блендер', 50_000, ['blender', 'mikser', 'mixer', 'kuxonniy kombayn', 'oshxona kombayn'], /\b(stroitel|qurilish|vann)/),
  T('meat_grinder', 'Go‘sht maydalagich', 'go‘sht maydalagich', 'мясорубка', 100_000,
    ['gosht maydalagich', 'gosht qiymalagich', 'myasorubk', 'elektromyasorubk', 'qiymalagich']),
  T('coffee', 'Qahva mashinasi', 'qahva mashinasi', 'кофемашина', 80_000,
    ['qahva mashina', 'qahva qaynatgich', 'qahva maydalagich', 'kofemashin', 'kofe mashin', 'kofevark', 'kofemolk', 'coffee machine']),
  T('air_fryer', 'Aerogril', 'aerogril', 'аэрогриль', 200_000, ['aerogril', 'aerofrit', 'air fryer', 'airfryer', 'fritur', 'frityur']),
  T('toaster', 'Toster va sendvichnitsa', 'toster', 'тостер', 60_000, ['toster', 'sendvich', 'buterbrodnits', 'vafelnits', 'elektrogril', 'elektr gril']),
  T('water_dispenser', 'Suv kuleri', 'kuler suv dispenser', 'кулер для воды', 150_000,
    ['kuler', 'kuller suv', 'suv sovutgich', 'suv sovutkich', 'suv dispenser', 'dispenser dlya vodi', 'suv kuler'], /\b(pro(ts|s)essor|cpu|am[45]|lga|korpus|kompyuter|rgb|argb|videokart)/),
  T('vacuum', 'Changyutgich', 'changyutgich', 'пылесос', 150_000,
    ['changyutgich', 'changyutkich', 'chang yutgich', 'chang yutkich', 'chang tozalagich', 'pilesos', 'vacuum cleaner'],
    /karcher.{0,20}\b2[ .]?\d{3}[ -]\d{3}/), // Karcher: 2.xxx-xxx — ehtiyot qism raqami, texnikaning o'zi 1.xxx bilan boshlanadi
  T('robot_vacuum', 'Robot changyutgich', 'robot changyutgich', 'робот-пылесос', 500_000,
    ['robot changyut', 'robot chang yut', 'robot pilesos', 'pilesos robot', 'changyutgich robot', 'robot vacuum']),
  T('iron', 'Dazmol', 'dazmol', 'утюг', 50_000, ['dazmol', 'utyug', 'otparivatel', 'bugli dazmol', 'parogenerator', 'steam iron'], /\b(soch|volos)/),
  T('hair', 'Fen, ustara va parvarish texnikasi', 'fen', 'фен', 40_000,
    ['fen$', 'soch quritgich', 'elektr ustara', 'elektrobritv', 'trimmer', 'epilyator', 'soch olish mashina', 'mashinka dlya strijki', 'stayler', 'ployka', 'vipryamitel'], /\b(stroitel|qurilish|payal|gazon|benzin)/),
  T('sewing', 'Tikuv mashinasi', 'tikuv mashinasi', 'швейная машина', 400_000, ['tikuv mashina', 'shveyn', 'overlok', 'sewing machine']),
  // Elektronika: faqat narxlari ko'rsatiladi
  T('tablet', 'Planshet', 'planshet', 'планшет', 300_000, ['planshet', 'ipad', 'galaxy tab', 'redmi pad', 'tablet$'], undefined, false),
  T('watch', 'Aqlli soat', 'smart soat', 'смарт часы', 50_000, ['smart soat', 'aqlli soat', 'smart chas', 'smart watch', 'smartwatch', 'apple watch', 'galaxy watch', 'redmi watch', 'fitnes braslet'], undefined, false),
  T('headphones', 'Quloqchin va kolonka', 'quloqchin', 'наушники', 20_000, ['quloqchin', 'naushnik', 'airpods', 'galaxy buds', 'redmi buds', 'earbuds', 'headphone', 'bluetooth kolonk', 'portativ kolonk', 'portativnaya kolonk'], undefined, false),
  T('smartphone', 'Smartfon', 'smartfon', 'смартфон', 100_000, ['smartfon', 'telefon', 'smartphone', 'iphone', 'ayfon', 'galaxy', 'redmi', 'poco$'], undefined, false),
  T('laptop', 'Noutbuk', 'noutbuk', 'ноутбук', 500_000, ['noutbuk', 'laptop', 'notebook', 'macbook', 'ultrabuk'], undefined, false),
  T('monitor', 'Monitor', 'monitor', 'монитор', 200_000, ['monitor'], undefined, false),
  T('computer', 'Kompyuter', 'kompyuter', 'компьютер', 500_000, ['kompyuter', 'monoblok', 'sistemniy blok'], undefined, false),
  T('console', 'O‘yin pristavkasi', 'o‘yin pristavkasi', 'игровая приставка', 200_000, ['oyin pristavk', 'igrovaya pristavk', 'playstation', 'xbox', 'nintendo'], undefined, false),
  T('printer', 'Printer', 'printer', 'принтер', 300_000, ['printer', 'mfu$'], undefined, false),
  T('camera', 'Fotoapparat', 'fotoapparat', 'фотоаппарат', 100_000, ['fotoapparat', 'fotokamera', 'videokamera', 'gopro'], undefined, false),
];

const BY_KEY = new Map(APPLIANCES.map((a) => [a.key, a]));
export const getAppliance = (key?: string | null): ApplianceType | null => (key && BY_KEY.get(key)) || null;

/** Umumiyroq so'rovga torroq turlar ham mos ("changyutgich" → robot ham) */
const ACCEPTS: Record<string, string[]> = {
  vacuum: ['robot_vacuum'],
  stove: ['gas_stove', 'electric_stove', 'hob'],
  gas_stove: ['stove'],
  electric_stove: ['stove'],
};
export function typeAccepts(wanted: string, found: string): boolean {
  return wanted === found || (ACCEPTS[wanted] || []).includes(found);
}

// ---------------------------------------------------------------- sarlavhani aniqlash
interface Hit { type: ApplianceType; start: number; end: number }

const COMPILED = APPLIANCES.flatMap((type) =>
  type.patterns.map((p) => ({ type, parts: p.split(' ').map((w) => (w.endsWith('$') ? { w: w.slice(0, -1), exact: true } : { w, exact: false })) }))
);

/** Birinchi harfi bo'yicha: har so'z faqat mos kelishi mumkin bo'lgan andozalar bilan solishtiriladi (tartibi saqlanadi) */
const BY_LETTER = new Map<string, typeof COMPILED>();
for (const c of COMPILED) { const k = c.parts[0].w[0]; const list = BY_LETTER.get(k); if (list) list.push(c); else BY_LETTER.set(k, [c]); }

function findHits(tk: string[]): Hit[] {
  const hits: Hit[] = [];
  for (let i = 0; i < tk.length; i++) {
    let best: Hit | null = null;
    for (const { type, parts } of BY_LETTER.get(tk[i][0]) || []) {
      if (i + parts.length > tk.length) continue;
      if (!parts.every((p, j) => (p.exact ? tk[i + j] === p.w : tk[i + j].startsWith(p.w)))) continue;
      const end = i + parts.length;
      if (!best || end > best.end) best = { type, start: i, end };
    }
    if (best) { hits.push(best); i = best.end - 1; }
  }
  // "kir yuvish mashinasi", "elektr choynagi" — turdosh so'z ham shu birikmaga kiradi
  for (const h of hits) if (h.end < tk.length && /^(mashina|mashinka|pech|panel|shkaf|kamera)/.test(tk[h.end])) h.end++;
  return hits;
}

/** Texnikaning o'zi emas: kimyo, ehtiyot qism, aksessuar, xizmat, o'yinchoq (so'z boshlari) */
const PART_STEMS = [
  'ochistitel', 'chistyash', 'chistk', 'tozalash', 'tozalovchi', 'tozalagich', 'sredstv', 'vosita', 'kukun', 'poroshok', 'sprey', 'spray', 'antinakip', 'nakip', 'kapsul', 'tabletk',
  'zapchast', 'qism', 'ehtiyot', 'detal', 'polka', 'rezin', 'uplotnitel', 'remont', 'tamir', 'kompressor', 'termostat', 'freon', 'xladagent',
  'podstavk', 'taglik', 'stabilizator', 'nakleyk', 'stiker', 'magnit', 'chexol', 'chehol', 'gilof', 'nakidk', 'yopqich', 'yopinchiq', 'qopqo', 'shlang', 'meshok', 'meshk', 'qopcha',
  'shetk', 'chotka', 'nasadk', 'filtr', 'poglotitel', 'aromatizator', 'organayzer', 'lotok', 'savat', 'ruchk', 'dverts', 'eshik', 'motor', 'dvigatel', 'nasos', 'pomp', 'rele', 'datchik',
  'plata', 'modul', 'remen', 'tasma', 'podshipnik', 'manjet', 'baraban', 'amortizator', 'kronshteyn', 'krepl', 'derjatel', 'kabel', 'shnur', 'provod', 'pult', 'pristavk', 'tyuner', 'antenn',
  'igrush', 'oyinchoq', 'konstruktor', 'kukol', 'arenda', 'ijara', 'ustanovk', 'ornatish', 'montaj', 'uslug', 'xizmat', 'dask', 'doska', 'taxta', 'komplektuyush', 'steklo', 'plyonk', 'plenk', 'knopk', 'zaglushk', 'forma', 'reshetk', 'konforka', 'kley', 'moyka',
];
/** "filtrli" — filtri bor texnika, qism emas; "chexoli", "moduli" esa -i qo'shimchali qismning o'zi */
const isPart = (w: string) => PART_STEMS.some((s) => w.startsWith(s)) && (!/(li|lik)$/.test(w) || PART_STEMS.some((s) => s.endsWith('l') && w === `${s}i`));
/** O'zbekcha izofa: "muzlatgich polkasi", "changyutgich filtri" */
const isOwnedPart = (w: string) => isPart(w) && /(i|si|lari|i?ning)$/.test(w);
/** Qisqa so'zlarda eng ko'p uchraydigan xatolar (umumiy qoida 5 harfdan boshlab ishlaydi) */
const SHORT_FIX: Record<string, string> = { istish: 'isitish', isitsh: 'isitish', isitsih: 'isitish', plta: 'plita', artl: 'artel', atrel: 'artel', arte: 'artel', samsng: 'samsung', tilvizor: 'televizor' };
const FOR_BEFORE = new Set(['dlya', 'na', 'nad', 'k', 'ot', 'pod', 'iz', 'for']);

export interface TitleClass {
  /** product — texnikaning o'zi; accessory — texnika uchun narsa; unknown — tur so'zi yo'q */
  kind: 'product' | 'accessory' | 'unknown';
  type: ApplianceType | null;
}

export const classifyTitle = memoText(classify);
/** "котëл": ba'zi e'lonlarda kirillcha ё o'rnida lotincha ë terilgan */
const withYo = (s: string) => s.replace(/ë/g, 'ё').replace(/Ë/g, 'Ё');
function classify(title: string): TitleClass {
  const tk = tokens(withYo(title));
  const flat = tk.join(' ');
  const hits = findHits(tk);
  if (!hits.length) return { kind: 'unknown', type: null };
  const valid = hits.filter((h) => !h.type.notIf?.test(flat));
  if (!valid.length) return { kind: 'accessory', type: null };

  const forOther = new Set<Hit>();
  // Ruscha: "… для холодильников и морозильных камер"
  tk.forEach((w, i) => {
    if (!FOR_BEFORE.has(w)) return;
    const reach = w === 'dlya' || w === 'for' ? 6 : 2;
    for (const h of valid) {
      if (h.start > i && h.start <= i + reach && !tk.slice(i, h.start).includes('|')) forOther.add(h);
    }
  });
  // O'zbekcha: "muzlatgich va muzlatkichlar uchun …"
  tk.forEach((w, i) => {
    if (w !== 'uchun') return;
    const near = valid.find((h) => h.end === i);
    if (near) for (const h of valid) if (h.start <= near.start) forOther.add(h);
  });
  const own = valid.filter((h) => !forOther.has(h));
  if (!own.length) return { kind: 'accessory', type: valid[0].type };

  const head = own[0];
  // Boshida kelgan "полка", "ремонт", "фильтр" — mahsulotning o'zi shu
  const before = tk.slice(0, head.start);
  if (before.some(isPart)) return { kind: 'accessory', type: head.type };
  const after = tk.slice(head.end, head.end + 3);
  const stop = after.indexOf('|');
  if ((stop >= 0 ? after.slice(0, stop) : after).some(isOwnedPart)) return { kind: 'accessory', type: head.type };
  return { kind: 'product', type: head.type };
}

// ---------------------------------------------------------------- so'rov
/** So'rovdagi texnika turi va qolgan so'zlar (brend, model, o'lcham) */
export function parseQueryType(query: string): { type: ApplianceType | null; accessory: boolean; rest: string[] } {
  const tk = tokens(withYo(query)).filter((w) => w !== '|');
  const c = classifyTitle(query);
  const hits = findHits(tk);
  const used = new Set<number>();
  for (const h of hits) if (c.type && h.type.key === c.type.key) for (let i = h.start; i < h.end; i++) used.add(i);
  return { type: c.kind === 'product' ? c.type : null, accessory: c.kind === 'accessory', rest: tk.filter((_, i) => !used.has(i)) };
}

/** To'g'ri yozilgan so'zlar: [solishtirish uchun, so'rovga yoziladigan ko'rinishi] */
const UZ_WORDS = [
  'muzlatgich', 'muzlatkich', 'sovutgich', 'sovutkich', 'televizor', 'konditsioner', 'changyutgich', 'changyutkich', 'isitgich', 'ventilyator', 'dazmol', 'blender', 'mikser', 'multivarka',
  'choynak', 'duxovka', 'mikroto‘lqinli', 'aerogril', 'toster', 'smartfon', 'telefon', 'noutbuk', 'planshet', 'quloqchin', 'monitor', 'printer', 'kompyuter', 'fotoapparat',
  'mashinasi', 'mashina', 'yuvish', 'quritish', 'tozalagich', 'namlagich', 'maydalagich', 'vytyajka', 'boyler', 'kolonka', 'robot', 'elektr', 'pishirish', 'trimmer', 'epilyator', 'sendvichnitsa', 'kamera', 'plita', 'kotyol', 'tikuv', 'qahva', 'inverter',
  'samsung', 'artel', 'shivaki', 'hofmann', 'hisense', 'haier', 'midea', 'indesit', 'electrolux', 'philips', 'tefal', 'bosch', 'xiaomi', 'premier', 'avalon', 'ziffler', 'goodwell', 'iphone', 'macbook', 'lenovo', 'huawei',
];
const RU_WORDS = [
  'холодильник', 'морозильник', 'телевизор', 'кондиционер', 'пылесос', 'стиральная', 'посудомоечная', 'машина', 'обогреватель', 'водонагреватель', 'вентилятор', 'утюг', 'блендер', 'миксер', 'мультиварка',
  'чайник', 'электрочайник', 'духовка', 'микроволновка', 'микроволновая', 'вытяжка', 'мясорубка', 'кофемашина', 'кофеварка', 'аэрогриль', 'тостер', 'смартфон', 'телефон', 'ноутбук', 'планшет', 'наушники', 'монитор', 'принтер', 'компьютер', 'газовая', 'плита', 'швейная', 'варочная', 'панель',
];
/** Lug'atdagi so'zga o'xshash, lekin boshqa ma'noli to'g'ri so'zlar — tuzatilmaydi */
const PROTECTED = new Set(
  ('media plitka plitkasi mashinka mashinkasi tester konverter konditer kompressor termostat radiator konvektor kombayn kitob kamin kampir kolonna kolonki quvish quruq printsip robotlar '
    + 'sovun sovuq isitish maydon telefonga choyshab qahvarang monitoring elektrod elektron elektronika elektrik teplovizor motor bosh boshqa artikul tikuvchi muzqaymoq muzlatish yuvinish yuvgich духовой духовая духовые').split(' ').map(phonetic)
);
const VOCAB: Array<{ k: string; out: string }> = [...UZ_WORDS, ...RU_WORDS].map((w) => ({ k: phonetic(w), out: w }));
const KNOWN = new Set(VOCAB.map((v) => v.k));
const SUFFIX = /(larining|lardan|larni|larga|lari|lar|ning|dan|ni|ga|si|i)$/;

function isKnown(k: string): boolean {
  if (KNOWN.has(k) || PROTECTED.has(k)) return true;
  // To'g'ri so'z + qo'shimcha ("muzlatgichlar", "холодильники")
  return VOCAB.some((v) => v.k.length >= 5 && k.startsWith(v.k) && k.length - v.k.length <= 5);
}

function nearest(word: string, tight = false): string | null {
  const k = phonetic(word);
  if (SHORT_FIX[k]) return SHORT_FIX[k];
  if (k.length < 5 || /\d/.test(k)) return null;
  if (isKnown(k)) return null;
  const cyr = /[а-яё]/i.test(word);
  let best: { out: string; d: number } | null = null;
  for (const cand of Array.from(new Set([k, k.replace(SUFFIX, '')]))) {
    if (cand.length < 5) continue;
    for (const v of VOCAB) {
      if (v.k[0] !== cand[0]) continue;
      const len = Math.min(cand.length, v.k.length);
      const max = tight ? 1 : len <= 4 ? 0 : len <= 6 ? 1 : len <= 9 ? 2 : 3;
      if (Math.abs(v.k.length - cand.length) > max) continue;
      const d = editDistance(cand, v.k) + (cyr === /[а-яё]/i.test(v.out) ? 0 : 0.5);
      if (d <= max + 0.5 && (!best || d < best.d)) best = { out: v.out, d };
    }
  }
  return best?.out ?? null;
}

/** Imlo xatosini tuzatadi. O'zgarmasa corrected=false va matn aynan qaytadi. */
export function correctQuery(raw: string): { query: string; corrected: boolean } {
  const words = String(raw || '').trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let changed = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = words[i + 1];
    // Bo'lib yozilgan so'z: "muz latgich"
    if (next && !/\d/.test(w + next) && phonetic(w + next).length >= 7 && !isKnown(phonetic(w)) && !isKnown(phonetic(next))) {
      const joined = w + next;
      const jk = phonetic(joined);
      const exact = VOCAB.find((v) => v.k === jk || jk.replace(SUFFIX, '') === v.k)?.out;
      const fix = exact || (nearest(w) || nearest(next) ? null : nearest(joined, true));
      if (fix) { out.push(fix); changed = true; i++; continue; }
    }
    // Qo'shib yozilgan: "kiryuvish"
    const glued = latinGlued(w);
    if (glued) { out.push(glued); changed = true; continue; }
    const fix = nearest(w);
    if (fix) { out.push(fix); changed = true; } else out.push(w);
  }
  return { query: out.join(' '), corrected: changed };
}

function latinGlued(w: string): string | null {
  const k = phonetic(w);
  if (/^kiryuvish/.test(k)) return 'kir yuvish';
  if (/^idishyuvish/.test(k)) return 'idish yuvish';
  if (/^gazplita/.test(k)) return 'gaz plita';
  if (/^suvisitgich/.test(k)) return 'suv isitgich';
  return null;
}

// ---------------------------------------------------------------- "Yanada arzonroq olish"
/**
 * YAGONA SOZLAMA: qaysi toifalarda «Yanada arzonroq olish» tugmasi chiqadi va so'rov qabul qilinadi.
 * Hozir faqat maishiy texnika. Elektronikani ham yoqish uchun ENABLE_ELECTRONICS_REQUESTS ni true qiling
 * (bitta toifa uchun esa kalitini EXTRA_REQUEST_TYPES ga yozing, masalan 'smartphone').
 */
const ENABLE_ELECTRONICS_REQUESTS = false;
const EXTRA_REQUEST_TYPES: string[] = [];
function acceptsRequests(type: ApplianceType | null): boolean {
  return Boolean(type && (type.household || ENABLE_ELECTRONICS_REQUESTS || EXTRA_REQUEST_TYPES.includes(type.key)));
}

/**
 * Tugma faqat maishiy texnikaning O'ZIDA chiqadi. Sarlavhada tur so'zi bo'lmasa ("LG GC-B257SSUV"),
 * qidiruv aniqlagan toifa (item.category) ishlatiladi.
 */
export function canAskCheaper(item: { title?: string; category?: string | null }): boolean {
  const c = classifyTitle(item.title || '');
  if (c.kind === 'accessory') return false;
  return acceptsRequests(c.type || getAppliance(item.category));
}

/** Avtomobil yoki ish stoli uchun kichik turi (12V changyutgich, avto muzlatgich, klaviatura changyutgichi) — uy texnikasi so'ralganda aralashmasligi kerak */
const CAR = /\b(avtomobil\w*|avto|avtopilesos\w*|dlya (avto\w*|mashin\w*)|mashina uchun|car|12 ?v|desktop|nastoln\w*|klaviatur\w*|stol usti)\b/;
export const isCarVersion = (text: string): boolean => CAR.test(latin(text));
