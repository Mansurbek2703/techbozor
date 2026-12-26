/** Mahsulot nomidan brendni aniqlash (taqqoslash va filtr uchun). Tartib muhim: uzun/aniq nomlar oldin. */
const BRANDS: Array<[string, RegExp]> = [
  ['Apple', /\b(apple|iphone|ipad|macbook|airpods|imac)\b/i],
  ['Samsung', /\bsamsung\b|самсунг/i],
  ['Xiaomi', /\b(xiaomi|redmi|poco|mi\s?band)\b|сяоми/i],
  ['Honor', /\bhonor\b/i],
  ['Huawei', /\bhuawei\b/i],
  ['Tecno', /\btecno\b/i],
  ['Infinix', /\binfinix\b/i],
  ['Vivo', /\bvivo\b/i],
  ['Oppo', /\boppo\b/i],
  ['Realme', /\brealme\b/i],
  ['OnePlus', /\boneplus\b/i],
  ['Nokia', /\bnokia\b/i],
  ['Google', /\bpixel\b/i],
  ['Artel', /\bartel\b|артель/i],
  ['Shivaki', /\bshivaki\b|шиваки/i],
  ['Hofmann', /\bhofmann\b/i],
  ['Avalon', /\bavalon\b/i],
  ['Immer', /\bimmer\b/i],
  ['Royal', /\broyal\b/i],
  ['Goodwell', /\bgoodwell\b/i],
  ['Ferre', /\bferre\b/i],
  ['Vesta', /\bvesta\b/i],
  ['Premier', /\bpremier\b/i],
  ['Ziffler', /\bziffler\b/i],
  ['Moonx', /\bmoonx\b/i],
  ['LG', /\blg\b/i],
  ['Sony', /\b(sony|playstation|ps5)\b/i],
  ['TCL', /\btcl\b/i],
  ['Hisense', /\bhisense\b/i],
  ['Haier', /\bhaier\b/i],
  ['Midea', /\bmidea\b/i],
  ['Gree', /\bgree\b/i],
  ['Beko', /\bbeko\b/i],
  ['Bosch', /\bbosch\b/i],
  ['Indesit', /\bindesit\b/i],
  ['Electrolux', /\belectrolux\b/i],
  ['Philips', /\bphilips\b/i],
  ['Tefal', /\btefal\b/i],
  ['Braun', /\bbraun\b/i],
  ['Polaris', /\bpolaris\b/i],
  ['Kitfort', /\bkitfort\b/i],
  ['Dyson', /\bdyson\b/i],
  ['Lenovo', /\b(lenovo|thinkpad|ideapad)\b/i],
  ['HP', /\b(hp|pavilion|victus|omen)\b/i],
  ['Asus', /\b(asus|vivobook|zenbook|tuf|rog)\b/i],
  ['Acer', /\b(acer|aspire|nitro)\b/i],
  ['Dell', /\b(dell|inspiron|latitude|vostro)\b/i],
  ['MSI', /\bmsi\b/i],
  ['Microsoft', /\b(xbox|surface)\b/i],
  ['Nintendo', /\bnintendo\b/i],
  ['JBL', /\bjbl\b/i],
  ['Canon', /\bcanon\b/i],
  ['Epson', /\bepson\b/i],
  ['Amazfit', /\bamazfit\b/i],
];

export const OTHER_BRAND = 'Boshqa';

export function detectBrand(title: string): string {
  const t = String(title || '');
  for (const [name, re] of BRANDS) if (re.test(t)) return name;
  return OTHER_BRAND;
}

/**
 * Ko'rsatish va filtr uchun qo'shimcha brendlar (O'zbekiston do'konlaridagi ro'yxatlardan).
 * detectBrand ro'yxatiga qo'shilmaydi: u saqlangan parametrlar kalitini hosil qiladi, o'zgarsa yozuvlar topilmay qoladi.
 * Tartib muhim: rang yoki oddiy so'z bo'lishi mumkin bo'lgan nomlar (Emerald, Aurora, Leader) oxirida.
 */
const MORE_BRANDS: Array<[string, RegExp]> = [
  'Karcher Dreame Trouver Moulinex Panasonic Thermex Gorenje Kenwood Siemens Janome Bernina Bernette Necchi Veritas Chayka Jack Gefest Hansa Sonifer Hyundai Candy Whirlpool Ariston Navien Welkin Vitek Redmond Rowenta Remington Babyliss DeLonghi Krups Nutribullet Ardesto Deerma Roborock Ecovacs Baseus Vaillant Baxi Toshiba Sharp Skyworth Loretto 7Tech Ecopower Minix Rulls Volto Aiwa Mitsubishi Daikin EPA BQ Delfa Liberty Saturn Scarlett Zanussi AEG Miele Teka Franke Cata Elica Simfer Volna Sirius Rapan Tuya Hoover Arnica Bissell Tineco Viomi Smartmi Levoit Boneco Dauken Casarte Kentatsu Lessar Ballu Timberk Nikura Warmhaus Casela Immergas Ferroli Beretta Bona',
  'Sonor Zermo Arizton Haizer Pollwon Kettler Solardevice WBT Daesung Beston Protherm Fitzman Buderus Viessmann',
  'Sitronic Arctic Aufit ARG AeroCool AVA Alonsa Lamo Resanta Hoco Proda Remax Yesido 2E Joybox Arshia EKF Potop',
  'Vitech Kleo Konnen Huamei Itimat Wincler Roffer Krona Vicalina Vestel Vestfrost Smeg Winia Atlant Rosso Becker Beltop Neoflam Snowcap',
  'Ufesa Lavazza Saeco Sokany Raf Aksion Blackton Vidarte Uakeen Geepas Fakang Laifen Oloey Ssmart Gazer',
  'Elite Accent Magna Emerald Aurora Leader Tobi',
].join(' ').split(' ').map((n) => [n, new RegExp(`(^|[^a-z0-9])${n.toLowerCase()}($|[^a-z0-9])`)]);
/** Boshqacha yoziladigan nomlar: kirillcha, ikki so'zli va faqat model kodining boshidan bilinadiganlar */
const SPELLED: Array<[string, RegExp]> = [
  // Model yoki kirish nomi boshqa brendga o'xshaydi: "Soundcore Liberty 4", "AORUS Elite", quloqchindagi "AUX"
  ['Anker', /(^|[^a-z])(anker|soundcore)($|[^a-z])/], ['Gigabyte', /(^|[^a-z])(gigabyte|aorus)($|[^a-z])/],
  ['AUX', /^(?!.*(quloq|naush|науш|колонк|гарнит|bluetooth|kabel|кабел|adapter|адаптер)).*(^|[^a-z0-9])aux($|[^a-z0-9])/],
  ['Karcher', /k[aä]rcher|керхер/], ['DeLonghi', /de.?longhi/], ['Gefest', /гефест/], ['Chayka', /чайка|shayka|chajka/], ['Jack', /(^|\s)jk-/],
  ['Russell Hobbs', /russell?\s?hobbs/], ['Number One', /number\s?one/], ['Green Lion', /green\s?lion/],
  ['Aksion', /аксион/], ['Konnen', /können/], ['Premier', /(^|\s)prm[a-z]*-?\d/], ['Resanta', /ресанта/], ['Atlant', /атлант/],
  ['Artel', /(^|\s)art[ -](vcc|md|mg|bl|si)[ -]/], ['Avalon', /(^|\s)avl-/], ['Shivaki', /(^|\s)shiv-/],
];
/** Lotin brendning bir-ikki harfi kirillcha terilgan e'lonlar: "Мidea", "Веkо", "Нofmann" */
const LOOKALIKE: Record<string, string> = { а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', х: 'x', у: 'y' };
const unmixed = (t: string) => t.replace(/[a-zа-яё]+/g, (w) => (/[a-z]/.test(w) && /[а-яё]/.test(w) ? w.replace(/[а-яё]/g, (c) => LOOKALIKE[c] || c) : w));

/** Xaridorga ko'rinadigan brend: kartochka, filtr va bozor xulosasida shu ishlatiladi */
export function filterBrand(title: string): string {
  const t = unmixed(String(title || '').toLowerCase());
  const known = detectBrand(t);
  if (known !== OTHER_BRAND) return known;
  return [...SPELLED, ...MORE_BRANDS].find(([, re]) => re.test(t))?.[0] || OTHER_BRAND;
}
