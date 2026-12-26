/**
 * Aqlli filtrlar: joriy natijalarni toraytiradi (yangi qidiruv boshlamaydi).
 * Qiymatlar faqat sarlavha va do'kon/rasmiy sahifadagi parametrlardan o'qiladi. Yozilmagan qiymat taxmin qilinmaydi —
 * bunday mahsulot "ma'lumot yozilmagan" deb alohida sanaladi.
 */
import { latin } from './text-normalize';
import { classifyTitle, getAppliance } from './appliances';

/** `official` — qator ishlab chiqaruvchining rasmiy sahifasidan olingan */
export interface SpecRow { label: string; value: string; official?: true }
export interface FilterableItem { title: string; source: string; category?: string; keySpecs?: string[]; specs?: SpecRow[] }

interface Ctx { title: string; specs: Array<{ l: string; v: string }>; all: string }
export interface FacetDef {
  /** Faqat filtr uchun: qiymat taxminiy, shuning uchun mahsulot kartasidagi parametrlarga yozilmaydi */
  filterOnly?: boolean;
  id: string;
  label: string;
  /** Tartib uchun: ro'yxat berilsa shu tartibda, bo'lmasa soni bo'yicha */
  order?: string[];
  /** Bir mahsulotda bir nechta qiymat bo'lishi mumkin (masalan No Frost + Inverter) */
  get: (c: Ctx) => string[];
}

const uniq = (a: string[]) => Array.from(new Set(a));
const buckets = (n: number | null, steps: Array<[number, string]>, last: string): string[] => {
  if (n === null) return [];
  for (const [max, label] of steps) if (n < max) return [label];
  return [last];
};

/** Avval parametr qatoridan (nomi mos bo'lsa), keyin sarlavhadan son o'qiydi */
function num(c: Ctx, labelRe: RegExp, titleRe: RegExp, min: number, max: number, notLabel?: RegExp): number | null {
  const ok = (n: number) => Number.isFinite(n) && n >= min && n <= max;
  for (const s of c.specs) {
    if (!labelRe.test(s.l) || notLabel?.test(s.l)) continue;
    const m = s.v.match(/\d+(?:[ ]\d{3})*(?:\.\d+)?/);
    if (m) { const n = Number(m[0].replace(/ /g, '')); if (ok(n)) return n; }
  }
  const m = c.title.match(titleRe);
  if (m) { const n = Number(String(m[1]).replace(/ /g, '')); if (ok(n)) return n; }
  return null;
}
/** Ha/yo'q parametr: sarlavhada so'z bo'lsa yoki parametr qatorida "ha/bor" bo'lsa */
function flag(c: Ctx, titleRe: RegExp, labelRe: RegExp): boolean | null {
  for (const s of c.specs) {
    if (!labelRe.test(s.l) && !titleRe.test(s.v)) continue;
    if (labelRe.test(s.l)) {
      if (/^(yoq|net|no$|mavjud emas|-|—|otsutstvuet)/.test(s.v)) return false;
      if (/^(ha|bor|da|yes|est|mavjud|\+)/.test(s.v) || titleRe.test(s.v)) return true;
      continue;
    }
    if (!/^(yoq|net)\b/.test(s.v)) return true;
  }
  return titleRe.test(c.title) ? true : null;
}

const COLORS: Array<[string, RegExp]> = [
  ['Oq', /\b(oq|beliy|belaya|beloe|white)\b/],
  ['Qora', /\b(qora|cherniy|chernaya|chernoe|black)\b/],
  ['Kumush', /\b(kumush\w*|serebrist\w*|silver)\b/],
  ['Kulrang', /\b(kulrang|seriy|seraya|seroe|gr[ae]y|grafit\w*|graphite)\b/],
  ['Po‘lat (inox)', /\b(inox|nerjav\w*|stalnoy|stal|zanglamas|steel)\b/],
  ['Bej', /\b(bej\w*|beige|kremov\w*)\b/],
  ['Qizil', /\b(qizil|krasn\w*|red)\b/],
  ['Ko‘k', /\b(kok|sin(iy|yaya)|golub\w*|blue)\b/],
  ['Yashil', /\b(yashil|zelen\w*|green)\b/],
  ['Oltin', /\b(oltin\w*|zolot\w*|gold)\b/],
];
const color: FacetDef = {
  id: 'color', label: 'Rangi',
  get: (c) => {
    const row = c.specs.find((s) => /^(rang|svet|color|korpus rang|svet korpusa)/.test(s.l));
    return COLORS.filter(([, re]) => re.test(row ? row.v : c.title)).map(([n]) => n).slice(0, 2);
  },
};
const inverter: FacetDef = {
  id: 'inverter', label: 'Kompressor / motor', order: ['Inverter', 'Oddiy (invertorsiz)'],
  get: (c) => {
    const f = flag(c, /\b(inv[ei]rt[eo]r\w*|inverter)\b/, /inv[ei]rt[eo]r/);
    if (f !== null) return [f ? 'Inverter' : 'Oddiy (invertorsiz)'];
    return /\b(on ?\/? ?off|standart kompressor)\b/.test(c.all) ? ['Oddiy (invertorsiz)'] : [];
  },
};
const energy: FacetDef = {
  id: 'energy', label: 'Energiya sinfi', order: ['A+++', 'A++', 'A+', 'A', 'B', 'C', 'D', 'E', 'F'],
  get: (c) => {
    const row = c.specs.find((s) => /energi|energo/.test(s.l) && /(sinf|klass|class|samarador|effektiv)/.test(s.l));
    const m = (row?.v || '').match(/\b([a-g])\s?(\+{0,3})/) || c.title.match(/\b(a)\s?(\+{1,3})/);
    return m ? [`${m[1].toUpperCase()}${m[2]}`] : [];
  },
};
const litres = /(?:^|[^\d.])(\d{1,4}(?:\.\d+)?)\s?(?:l|litr\w*|lt)\b/;
const VOL = /(hajm|obyom|obem|xajm|sigim|vmestim|capacity|volume)/;
const volume = (label: string, steps: Array<[number, string]>, last: string, min: number, max: number): FacetDef => ({
  id: 'volume', label, order: [...steps.map((s) => s[1]), last],
  get: (c) => buckets(num(c, new RegExp(`(umumiy|obsh|polezn|foydali).*${VOL.source}`), /$^/, min, max) ?? num(c, VOL, litres, min, max, /(muzlat\w* kamera|moroz|freez|xotira|batareya|akkum)/), steps, last),
});
const watts = (label: string, steps: Array<[number, string]>, last: string): FacetDef => ({
  id: 'power', label, order: [...steps.map((s) => s[1]), last],
  get: (c) => {
    const kw = c.title.match(/(\d+(?:\.\d+)?)\s?k(?:vt|w)\b/);
    const row = c.specs.find((s) => /(quvvat|moshnost|power)/.test(s.l) && !/(sorish|vsasiv|shovqin|tez)/.test(s.l));
    if (row) {
      const m = row.v.match(/(\d+(?:[ ]\d{3})?(?:\.\d+)?)\s?(k?)(?:vt|w)?/);
      if (m) return buckets(Number(m[1].replace(/ /g, '')) * (m[2] || Number(m[1]) < 20 ? 1000 : 1), steps, last);
    }
    if (kw) return buckets(Number(kw[1]) * 1000, steps, last);
    const w = c.title.match(/(\d{3,4})\s?(?:vt|w)\b/);
    return buckets(w ? Number(w[1]) : null, steps, last);
  },
});

const DIAG: Array<[number, string]> = [[33, '32" va kichik'], [44, '40–43"'], [53, '50–52"'], [60, '55–58"'], [70, '65"']];
const diagonal: FacetDef = {
  id: 'size', label: 'O‘lcham (dyuym)', order: [...DIAG.map((d) => d[1]), '75" va katta'],
  get: (c) => {
    const n = num(c, /diagonal|ekran olcham|razmer ekran/, /(?:^|[^\d.])(\d{2,3}(?:\.\d)?)\s?(?:"|dyuym|duym|inch)/, 19, 120)
      // Model kodidagi diagonal: UE43CU7100, 55UR78006, A43LC — sarlavhada televizor ekani allaqachon ma'lum
      ?? num(c, /$^/, /\b(?:ue|qe|oled|ua|a|kd-?|xr-?|tv|l|h|led)?-?(2[48]|32|4[0235789]|5[0558]|6[05]|7[057]|8[2356]|98|100)(?:[a-z]{1,3}\d|\b)/, 19, 120);
    return buckets(n, DIAG, '75" va katta');
  },
};

const FACETS: Record<string, FacetDef[]> = {
  fridge: [
    volume('O‘lcham (hajmi)', [[200, '200 litrgacha'], [300, '200–299 litr'], [400, '300–399 litr'], [500, '400–499 litr']], '500 litr va katta', 40, 900),
    { id: 'frost', label: 'Muzdan tushirish', order: ['No Frost', 'Low Frost', 'Tomchili'],
      get: (c) => (/\b((full|total)? ?no ?-?frost|nofrost|nou frost|muzlamas)\b/.test(c.all) ? ['No Frost'] : /\b(low ?frost|lou frost|less ?frost)\b/.test(c.all) ? ['Low Frost'] : /\b(kapeln\w*|tomchi\w*|de ?-?frost|defrost|statich\w*)\b/.test(c.all) ? ['Tomchili'] : []) },
    inverter,
    { id: 'doors', label: 'Turi', order: ['Side-by-side', 'Ko‘p eshikli', 'Ikki kamerali', 'Bir kamerali'],
      get: (c) => (/side ?-?by ?-?side|sbs\b/.test(c.all) ? ['Side-by-side'] : /(french door|multi ?-?door|kop eshikli|mnogodver|chetirexdver|4 eshik)/.test(c.all) ? ['Ko‘p eshikli'] : /(dvuxkamer|ikki kamera|2 kamera|2-kamer|ikki eshik|dvuxdver)/.test(c.all) ? ['Ikki kamerali'] : /(odnokamer|bir kamera|1 kamera|1-kamer|odnodver)/.test(c.all) ? ['Bir kamerali'] : []) },
    { id: 'height', label: 'Balandligi', order: ['150 sm gacha', '150–179 sm', '180–199 sm', '200 sm va baland'],
      get: (c) => {
        let n = num(c, /^(balandli|visota)/, /(?:h|balandligi|visota)\s?=?\s?(\d{2,3})\s?sm/, 40, 2300);
        if (n !== null && n > 300) n /= 10; // mm
        return buckets(n, [[150, '150 sm gacha'], [180, '150–179 sm'], [200, '180–199 sm']], '200 sm va baland');
      } },
    energy, color,
  ],
  tv: [
    diagonal,
    { id: 'res', label: 'Tasvir sifati', order: ['8K', '4K UHD', 'Full HD', 'HD'],
      get: (c) => (/\b8k\b/.test(c.all) ? ['8K'] : /\b(4k|uhd|ultra ?hd|3840)/.test(c.all) ? ['4K UHD'] : /\b(full ?hd|fhd|1920)/.test(c.all) ? ['Full HD'] : /\b(hd ?ready|hd|1366)\b/.test(c.all) ? ['HD'] : []) },
    { id: 'panel', label: 'Ekran turi', get: (c) => (/\bmini ?-?led\b/.test(c.all) ? ['Mini LED'] : /\bqned\b/.test(c.all) ? ['QNED'] : /\bnano ?cell\b/.test(c.all) ? ['NanoCell'] : /\b(neo ?)?qled\b/.test(c.all) ? ['QLED'] : /\boled\w*\b/.test(c.all) ? ['OLED'] : /\bled\b/.test(c.all) ? ['LED'] : []) },
    { id: 'os', label: 'Smart TV', get: (c) => {
      const os = /google ?tv/.test(c.all) ? 'Google TV' : /android/.test(c.all) ? 'Android TV' : /tizen/.test(c.all) ? 'Tizen' : /webos|web os/.test(c.all) ? 'webOS' : /vidaa/.test(c.all) ? 'VIDAA' : '';
      const f = flag(c, /\bsmart\b/, /smart ?tv/);
      return os ? ['Smart TV bor', os] : f === null ? [] : [f ? 'Smart TV bor' : 'Smart TV yo‘q'];
    } },
    { id: 'hz', label: 'Kadr chastotasi', order: ['50–60 Gs', '100–120 Gs', '144 Gs va yuqori'], get: (c) => buckets(num(c, /chastota/, /(\d{2,3})\s?(?:hz|gs|gts)\b/, 49, 300), [[99, '50–60 Gs'], [130, '100–120 Gs']], '144 Gs va yuqori') },
    color,
  ],
  washing: [
    { id: 'load', label: 'O‘lcham (sig‘imi)', order: ['5 kg gacha', '6 kg', '7 kg', '8 kg', '9 kg', '10 kg va katta'],
      get: (c) => {
        // Nomida yozilgan kg birinchi: saqlangan parametr qo'shni modeldan (TG80 → TG70P 7kg) kelib qolishi mumkin
        const kg = /(?:^|[^\d.])(\d{1,2}(?:\.\d)?)(?:\/\d+(?:\.\d)?)?\s?kg\b/;
        const n = num({ ...c, specs: [] }, /$^/, kg, 2, 25) ?? num(c, /(yuklash|zagruzk|sigim|vmestim)/, kg, 2, 25, /(quritish|sushk)/);
        return n === null ? [] : [n < 6 ? '5 kg gacha' : n >= 10 ? '10 kg va katta' : `${Math.floor(n)} kg`]; } },
    inverter,
    { id: 'kind', label: 'Turi', get: (c) => {
      const out: string[] = [];
      if (/(poluavtomat|yarim ?avtomat)/.test(c.all)) out.push('Yarim avtomat');
      else if (/(avtomat|frontal)/.test(c.all)) out.push('Avtomat');
      if (/(s sushkoy|quritgichli|quritish bilan|wash ?& ?dry|stiralno-sushiln)/.test(c.all)) out.push('Quritgichli');
      if (/\b(steam|bug|par(om)?)\b/.test(c.all)) out.push('Bug‘ bilan yuvish');
      return out;
    } },
    { id: 'spin', label: 'Siqish tezligi', order: ['1000 gacha', '1000–1199', '1200–1399', '1400 va yuqori'], get: (c) => buckets(num(c, /(siqish|otjim|aylanish)/, /(\d{3,4})\s?(?:ob|rpm|ayl)/, 300, 2000), [[1000, '1000 gacha'], [1200, '1000–1199'], [1400, '1200–1399']], '1400 va yuqori') },
    energy, color,
  ],
  ac: [
    { id: 'btu', label: 'O‘lcham (xona maydoni)', order: ['7–9 (25 m² gacha)', '12 (35 m² gacha)', '18 (50 m² gacha)', '24 (70 m² gacha)', '30 va kuchli'],
      get: (c) => {
        let n = num(c, /btu|bte/, /(\d{1,2}[ .]?\d{3})\s?(?:btu|bte)/, 5000, 100000);
        if (n === null) { const t = c.title.match(/(\d{1,2}[ .]000)\b/) || c.title.match(/\b(\d{1,2})\s?(?:lik|k btu|btu)\b/); if (t) { n = Number(t[1].replace(/[ .]/g, '')); if (n < 100) n *= 1000; } }
        if (n === null) { const t = c.title.match(/[a-z-](07|09|12|18|24|30|36|48|60)(?:[a-z]|\b)/); if (t) n = Number(t[1]) * 1000; }
        if (n === null) { const a = num(c, /(maydon|ploshad)/, /(\d{2,3})\s?(?:m2|kv ?\.?m)/, 10, 250); if (a !== null) n = a <= 27 ? 9000 : a <= 38 ? 12000 : a <= 55 ? 18000 : a <= 75 ? 24000 : 36000; }
        return buckets(n, [[10500, '7–9 (25 m² gacha)'], [15000, '12 (35 m² gacha)'], [21000, '18 (50 m² gacha)'], [28000, '24 (70 m² gacha)']], '30 va kuchli');
      } },
    inverter,
    { id: 'form', label: 'Turi', get: (c) => (/(kolon|napoln|shkaf|yerda turadigan)/.test(c.all) ? ['Kolonnali'] : /(mobiln|mobil |portativ|kochma)/.test(c.all) ? ['Mobil'] : /(kasset|kaset)/.test(c.all) ? ['Kassetali'] : /(devor|nasten|split)/.test(c.all) ? ['Devorga'] : []) },
    { id: 'wifi', label: 'Wi-Fi', get: (c) => { const f = flag(c, /\bwi-?fi\b/, /wi-?fi/); return f === null ? [] : [f ? 'Bor' : 'Yo‘q']; } },
    energy, color,
  ],
  vacuum: [
    { id: 'kind', label: 'Turi', get: (c) => {
      const out: string[] = [];
      if (/robot/.test(c.all)) out.push('Robot');
      if (/(simsiz|besprovod|akkumulyator|vertikal|cordless)/.test(c.all) && !out.length) out.push('Simsiz / vertikal');
      if (/(yuvuvchi|moyush|vlajn|nam tozalash|suv filtr|akvafiltr)/.test(c.all)) out.push('Yuvuvchi');
      if (/(meshk|qopli)/.test(c.all) && !/bez meshk/.test(c.all)) out.push('Qopli');
      else if (/(konteyner|siklon|qopsiz|bez meshk)/.test(c.all)) out.push('Konteynerli');
      return out;
    } },
    watts('Quvvati', [[1000, '1000 Vt gacha'], [1800, '1000–1799 Vt'], [2200, '1800–2199 Vt']], '2200 Vt va kuchli'),
    color,
  ],
  microwave: [
    volume('O‘lcham (hajmi)', [[20, '20 litrgacha'], [25, '20–24 litr'], [30, '25–29 litr']], '30 litr va katta', 10, 60),
    { id: 'grill', label: 'Grill', get: (c) => { const f = flag(c, /\bgri(l|ll)\b/, /gril/); return f === null ? [] : [f ? 'Grill bor' : 'Grillsiz']; } },
    { id: 'control', label: 'Boshqaruv', get: (c) => (/(sensor|elektron|raqamli)/.test(c.all) ? ['Sensorli / elektron'] : /(mexanik)/.test(c.all) ? ['Mexanik'] : []) },
    color,
  ],
  gas_stove: [
    { id: 'width', label: 'O‘lcham (eni)', order: ['50 sm', '55 sm', '60 sm', '80–90 sm'],
      get: (c) => { let n = num(c, /^(eni|kengligi|shirina)/, /(?:^|\D)(50|55|60|80|90)\s?(?:x|sm|\*)/, 45, 950); if (n !== null && n > 200) n /= 10; return n === null ? [] : [n < 53 ? '50 sm' : n < 58 ? '55 sm' : n < 70 ? '60 sm' : '80–90 sm']; } },
    { id: 'burners', label: 'Konforkalar', get: (c) => { const n = num(c, /konfork|gorelk/, /(\d)\s?(?:ta )?(?:konfork|gorel)/, 1, 8); return n === null ? [] : [`${n} ta`]; } },
    { id: 'oven', label: 'Duxovka', get: (c) => (/(elektr\w* duxovk|duxovk\w* elektr|gazoelektr|kombinir|gaz.?elektr)/.test(c.all) ? ['Elektr duxovka'] : /(gaz\w* duxovk|duxovk\w* gaz)/.test(c.all) ? ['Gaz duxovka'] : []) },
    color,
  ],
  water_heater: [
    volume('O‘lcham (hajmi)', [[31, '30 litrgacha'], [51, '40–50 litr'], [81, '60–80 litr']], '100 litr va katta', 4, 500),
    { id: 'kind', label: 'Turi', get: (c) => (/(gaz|kolonk)/.test(c.all) ? ['Gazli'] : /(protochn|oqimli)/.test(c.all) ? ['Oqimli elektr'] : /(nakopit|boyler|elektr)/.test(c.all) ? ['Bakli elektr'] : []) },
    watts('Quvvati', [[1600, '1,5 kVt gacha'], [2100, '2 kVt gacha']], '2 kVt dan kuchli'),
    color,
  ],
  smartphone: [
    { id: 'mem', label: 'Xotira', order: ['64 GB', '128 GB', '256 GB', '512 GB', '1 TB'], get: (c) => { if (/\b1\s?tb\b/.test(c.all)) return ['1 TB']; const m = c.title.match(/\b(64|128|256|512)\s?(?:gb)?\b/) || c.all.match(/\b(64|128|256|512)\s?gb\b/); return m ? [`${m[1]} GB`] : []; } },
    { id: 'ram', label: 'Operativ xotira', get: (c) => { const n = num(c, /(operativ|ram)/, /\b(\d{1,2})\s?(?:gb)?\s?[/+]\s?(?:64|128|256|512|1)/, 1, 24); return n === null ? [] : [`${n} GB`]; } },
    color,
  ],
  laptop: [
    { id: 'ram', label: 'Operativ xotira', get: (c) => { const n = num(c, /(operativ|ram)/, /\b(4|8|12|16|24|32|64)\s?gb\b/, 2, 128); return n === null ? [] : [`${n} GB`]; } },
    { id: 'cpu', label: 'Protsessor', get: (c) => { const m = c.all.match(/\b(?:core )?(i[3579])\b/); if (m) return [`Core ${m[1]}`]; const u = c.all.match(/\bultra ([579])\b/); if (u) return [`Core Ultra ${u[1]}`]; const r = c.all.match(/\bryzen ?(?:ai )?([3579])\b/); if (r) return [`Ryzen ${r[1]}`]; const a = c.all.match(/\b(m[1-5])\b/); return a ? [`Apple ${a[1].toUpperCase()}`] : []; } },
    color,
  ],
};
FACETS.freezer = FACETS.fridge.filter((f) => ['volume', 'frost', 'height', 'energy', 'color'].includes(f.id));
FACETS.robot_vacuum = FACETS.vacuum;
FACETS.stove = FACETS.electric_stove = FACETS.gas_stove;
FACETS.oven = [volume('O‘lcham (hajmi)', [[40, '40 litrgacha'], [60, '40–59 litr'], [70, '60–69 litr']], '70 litr va katta', 8, 130), color];
FACETS.multicooker = FACETS.air_fryer = [volume('O‘lcham (hajmi)', [[4, '4 litrgacha'], [6, '4–5 litr']], '6 litr va katta', 1, 30), watts('Quvvati', [[900, '900 Vt gacha'], [1500, '900–1499 Vt']], '1500 Vt va kuchli'), color];
FACETS.kettle = [volume('O‘lcham (hajmi)', [[1.5, '1,5 litrgacha'], [2, '1,5–1,9 litr']], '2 litr va katta', 0.3, 8), watts('Quvvati', [[1600, '1500 Vt gacha'], [2000, '1600–1999 Vt']], '2000 Vt va kuchli'), color];
FACETS.dryer = FACETS.washing.filter((f) => ['load', 'inverter', 'energy', 'color'].includes(f.id));
FACETS.dishwasher = [
  { id: 'sets', label: 'O‘lcham (komplekt)', get: (c) => { const n = num(c, /(komplekt|toplam)/, /(\d{1,2})\s?(?:komplekt|toplam|kishilik)/, 4, 20); return n === null ? [] : [`${n} komplekt`]; } },
  { id: 'width', label: 'Eni', get: (c) => { let n = num(c, /^(eni|kengligi|shirina)/, /\b(45|55|60)\s?sm\b/, 40, 650); if (n !== null && n > 200) n /= 10; return n === null ? [] : [n < 50 ? '45 sm' : '60 sm']; } },
  inverter, energy, color,
];
const kinds = (label: string, list: Array<[string, RegExp]>): FacetDef => ({
  id: 'kind', label, filterOnly: true, get: (c) => { const hit = list.find(([, re]) => re.test(c.title)) || list.find(([, re]) => re.test(c.all)); return hit ? [hit[0]] : []; },
});
FACETS.hood = [
  { id: 'width', label: 'O‘lcham (eni)', filterOnly: true, order: ['50 sm', '60 sm', '90 sm'],
    get: (c) => { let n = num(c, /^(eni|kengligi|shirina)/, /(?:^|\D)(50|60|90)\s?(?:sm|x)/, 45, 1000); if (n !== null && n > 200) n /= 10; return n === null ? [] : [n < 55 ? '50 sm' : n < 75 ? '60 sm' : '90 sm']; } },
  { id: 'flow', label: 'Unumdorligi', filterOnly: true, order: ['500 m³/soat gacha', '500–799 m³/soat', '800 m³/soat va kuchli'],
    get: (c) => buckets(num(c, /(unumdor|proizvoditel|havo sarfi)/, /(\d{3,4})\s?(?:m3|kub)/, 100, 2500), [[500, '500 m³/soat gacha'], [800, '500–799 m³/soat']], '800 m³/soat va kuchli') },
  color,
];
FACETS.coffee = [
  kinds('Turi', [['Kapsulali', /kaps[uo]l/], ['Avtomat', /(avtomatich\w* kofe|kofemashin\w* avtomat|avtomat qahva)/], ['Shoxli (espresso)', /(rojkov|shoxli|espresso)/], ['Tomchili', /(kapeln|tomchi)/], ['Geyzer / turka', /(geyzer|turka)/]]),
  watts('Quvvati', [[1000, '1000 Vt gacha'], [1450, '1000–1449 Vt']], '1450 Vt va kuchli'), color,
];
FACETS.blender = [
  kinds('Turi', [['Portativ', /portativ/], ['Qo‘l blenderi', /(pogrujn|pogrujnoy|qol blender|hand blender)/], ['Mikser', /mi(ks|x)er/], ['Stol ustida', /(stasionar|statsionar|nastoln|stol usti)/]]),
  watts('Quvvati', [[500, '500 Vt gacha'], [1000, '500–999 Vt']], '1000 Vt va kuchli'), color,
];
FACETS.heater = [
  kinds('Turi', [['Konvektor', /konvektor/], ['Moyli radiator', /(maslyan|moyli)/], ['Issiq havo purkagich', /(teploventil|issiq havo|pushka)/], ['Infraqizil', /(infrak|infraq|karbon|kvars)/], ['Elektrokamin', /kamin/]]),
  watts('Quvvati', [[1100, '1000 Vt gacha'], [1600, '1100–1500 Vt'], [2100, '1600–2000 Vt']], '2000 Vt dan kuchli'), color,
];
FACETS.iron = [
  kinds('Turi', [['Bug‘ generatorli', /parogenerator|bug.? generator/], ['Bug‘lagich', /(otparivatel|buglagich|bug.?lagich)/], ['Simsiz', /(simsiz|besprovod)/], ['Oddiy dazmol', /^(?!.*\b(?:taxta|doska|soch|volos)).*(dazmol|utyug)/]]),
  watts('Quvvati', [[1800, '1800 Vt gacha'], [2400, '1800–2399 Vt'], [2800, '2400–2799 Vt']], '2800 Vt va kuchli'), color,
];
FACETS.boiler = [
  { id: 'circuits', label: 'Vazifasi', filterOnly: true, order: ['Isitish va issiq suv (2 konturli)', 'Faqat isitish (1 konturli)'],
    get: (c) => {
      const n = num(c, /^konturlar soni/, /(?:^|\D)([12])\s?-?\s?(?:h\s?)?-?kontur/, 1, 2) ?? (/(dvuxkontur|ikki kontur)/.test(c.title) ? 2 : /(odnokontur|bir kontur)/.test(c.title) ? 1 : null);
      return n === null ? [] : [n === 2 ? 'Isitish va issiq suv (2 konturli)' : 'Faqat isitish (1 konturli)'];
    } },
  watts('Quvvati', [[18001, '18 kVt gacha'], [25000, '18–24 kVt'], [32000, '25–31 kVt']], '32 kVt va kuchli'), color,
];
FACETS.sewing = [
  { id: 'ops', label: 'Tikuv turlari soni', filterOnly: true, order: ['15 tagacha', '15–29 ta', '30–99 ta', '100 ta va ko‘p'],
    get: (c) => buckets(num(c, /(operats|operasiya|chok turlari|strochk)/, /(\d{1,4})\s?(?:operats|operasiya|strochek|ta chok)/, 1, 3000), [[15, '15 tagacha'], [30, '15–29 ta'], [100, '30–99 ta']], '100 ta va ko‘p') },
  kinds('Turi', [['Overlok', /(overlok|serger)/], ['Kashta tikadigan', /(kashta|vishival)/], ['Sanoat', /(sanoat|promishlen|jack)/]]), color,
];
const DEFAULT_FACETS: FacetDef[] = [watts('Quvvati', [[500, '500 Vt gacha'], [1000, '500–999 Vt'], [2000, '1000–1999 Vt']], '2000 Vt va kuchli'), color];

/** Qidiruvdagi texnika turi uchun filtrlar. Tur noma'lum bo'lsa — faqat rang */
export function facetsFor(type?: string | null): FacetDef[] {
  if (!type || !getAppliance(type)) return [color];
  return FACETS[type] || DEFAULT_FACETS;
}

/** Natijalardagi eng ko'p uchragan texnika turi */
export function dominantType(items: FilterableItem[]): string | null {
  const n = new Map<string, number>();
  for (const i of items) {
    const k = classifyTitle(i.title).type?.key || i.category;
    if (k && getAppliance(k)) n.set(k, (n.get(k) || 0) + 1);
  }
  const top = Array.from(n.entries()).sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= items.length / 2 ? top[0] : null;
}

export type Attrs = Record<string, string[]>;
export function attributesOf(item: FilterableItem, facets: FacetDef[]): Attrs {
  const rows = [
    ...(item.specs || []),
    ...(item.keySpecs || []).map((s) => { const [l, ...v] = String(s).split(':'); return v.length ? { label: l, value: v.join(':') } : { label: '', value: l }; }),
  ];
  const specs = rows.map((r) => ({ l: latin(r.label), v: latin(r.value) }));
  const title = latin(item.title);
  const ctx: Ctx = { title, specs, all: `${title} | ${specs.map((s) => (/^(yoq|net|no$|-|—)/.test(s.v) ? '' : `${s.l} ${s.v}`)).join(' | ')}` };
  const out: Attrs = {};
  for (const f of facets) out[f.id] = uniq(f.get(ctx));
  return out;
}

export type Selected = Record<string, string[]>;
/** Filtrlar orasida "VA", bitta filtr ichidagi qiymatlar orasida "YOKI" */
export function matches(attrs: Attrs, selected: Selected, skip?: string): 'yes' | 'no' | 'unknown' {
  let unknown = false;
  for (const [id, values] of Object.entries(selected)) {
    if (!values.length || id === skip) continue;
    const have = attrs[id] || [];
    if (!have.length) { unknown = true; continue; }
    if (!have.some((v) => values.includes(v))) return 'no';
  }
  return unknown ? 'unknown' : 'yes';
}

/**
 * Qidiruvdan tashqari, bazadagi shu turdagi takliflar. `base` — so'rovning o'zida yozilgan shartlar (brend, o'lcham): foydalanuvchi
 * o'sha filtrda boshqa qiymat tanlamaguncha amal qiladi.
 */
export interface Extra { all: Attrs[]; base: Selected }

export interface FacetView { id: string; label: string; options: Array<{ value: string; count: number }>; }
/** Har qiymat yonidagi son boshqa tanlangan filtrlarni hisobga oladi */
export function facetViews(all: Attrs[], facets: Array<Pick<FacetDef, 'id' | 'label' | 'order'>>, selected: Selected, extra?: Extra): FacetView[] {
  const total = all.length + (extra?.all.length || 0);
  return facets
    .map((f) => {
      const n = new Map<string, number>();
      const add = (list: Attrs[], sel: Selected) => {
        for (const a of list) {
          const ok = matches(a, sel, f.id) === 'yes';
          for (const v of a[f.id] || []) n.set(v, (n.get(v) || 0) + (ok ? 1 : 0));
        }
      };
      add(all, selected);
      if (extra) add(extra.all, { ...extra.base, ...selected });
      for (const v of selected[f.id] || []) if (!n.has(v)) n.set(v, 0);
      const options = Array.from(n.entries()).map(([value, count]) => ({ value, count }));
      options.sort((a, b) => (f.order ? f.order.indexOf(a.value) - f.order.indexOf(b.value) : b.count - a.count || a.value.localeCompare(b.value, 'uz', { numeric: true })));
      return { id: f.id, label: f.label, options };
    })
    // Hamma mahsulotda bir xil bo'lgan yagona qiymat tanlov bermaydi
    .filter((f) => f.options.length > 1 || (selected[f.id] || []).length > 0 || (f.options.length === 1 && f.options[0].count < total));
}
