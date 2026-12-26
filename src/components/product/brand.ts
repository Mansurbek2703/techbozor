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

/** Faqat filtr uchun: saqlash kalitlari (detectBrand) o'zgarmasin deb alohida turadi */
const MORE_BRANDS: Array<[string, RegExp]> = 'Karcher Dreame Moulinex Panasonic Thermex Gorenje Kenwood Siemens Janome Bernina Bernette Necchi Veritas Chayka Jack Gefest Hansa Sonifer Hyundai Candy Whirlpool Ariston Navien Welkin Vitek Redmond Rowenta Remington Babyliss DeLonghi Krups Nutribullet Ardesto Deerma Roborock Ecovacs Baseus Vaillant Baxi Toshiba Sharp Skyworth Loretto 7Tech Ecopower Minix Rulls Volto Aiwa Mitsubishi Daikin AUX EPA BQ Delfa Liberty Saturn Scarlett Zanussi AEG Miele Teka Franke Cata Elica Simfer Volna Elite Sirius Rapan Tuya Hoover Arnica Bissell Tineco Viomi Smartmi Levoit Boneco Dauken Casarte Kentatsu Lessar Ballu Timberk Nikura Warmhaus Casela Immergas Ferroli Beretta Bona'.split(' ').map((n) => [n, new RegExp(`(^|[^a-z0-9])${n.toLowerCase()}($|[^a-z0-9])`)]);
const CYRILLIC: Array<[string, RegExp]> = [['Karcher', /k[aä]rcher|керхер/], ['DeLonghi', /de.?longhi/], ['Gefest', /гефест/], ['Chayka', /чайка|shayka/], ['Jack', /(^|\s)jk-/]];
export function filterBrand(title: string): string {
  const known = detectBrand(title);
  if (known !== OTHER_BRAND) return known;
  const t = String(title || '').toLowerCase();
  return [...CYRILLIC, ...MORE_BRANDS].find(([, re]) => re.test(t))?.[0] || OTHER_BRAND;
}
