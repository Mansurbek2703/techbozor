import { classifyTitle, parseQueryType, typeAccepts } from './appliances';
import { filterBrand, OTHER_BRAND } from '@/components/product/brand';
import { latin } from './text-normalize';
import { withBreaker } from './circuit-breaker';
export interface PriceInsightData {
  level: string;
  sub: string;
  chart_points: Array<[string, string, number, number]>;
  facts: Array<{ label: string; value: string; sub?: string }>;
  note: string;
}

export interface BestBannerData {
  title: string;
  image: string;
  store: string;
  price: string;
  link: string;
}

export interface SerpProductItem {
  id: string;
  title: string;
  price: string;
  priceNumber?: number;
  oldPrice?: string;
  oldPriceNumber?: number;
  discount?: number;
  source: string;
  storeBadge?: string;
  storeLogo?: string;
  link: string;
  directUrl?: string;
  thumbnail: string;
  images?: string[];
  snippet?: string;
  rating?: number;
  reviews?: number;
  region?: string;
  keySpecs?: string[];
  warranty?: string;
  deliveryInfo?: string;
  installment?: string;
  monthlyKwh?: number;
  monthlyCostUzs?: number;
  roiVerdict?: string;
  category?: string;
  brand?: string;
  currency?: string;
  availability?: string;
  location?: string;
  collectedAt?: string;
  badges?: string[];
  isBestPrice?: boolean;
  /** Qaysi provayderdan kelgani (olcha, asaxiy, maxprofit, serpapi, ...) */
  provider?: string;
  /** Ishonch darajasi 0..1 (search-quality) */
  confidence?: number;
}

export function getSerpApiKey(): string {
  return (process.env.SERPAPI_API_KEY || '').trim();
}

/**
 * 🇺🇿 3.1. Manbalar Oq Ro'yxati (Whitelist Stores) - Texnik Topshiriq
 */
/**
 * 🇺🇿 3.1. O'zbekiston Milliy Do'konlari Bazasi (The 30+ Whitelist - V16.0)
 * Butun respublika bo'ylab (jumladan Xorazm, Samarqand va barcha viloyatlarda) yetkazib beradigan yoki filiallari mavjud tarmoqlar
 */
/** Faqat O'zbekiston bozori: MDH va global platformalar ataylab olib tashlangan */
export const ALLOWED_DOMAINS = [
  // O'zbekiston platformalari
  "uzum.uz", "wildberries.uz", "sello.uz", "asaxiy.uz", "olcha.uz",
  "texnomart.uz", "mediapark.uz", "alifshop.uz", "olx.uz", "glotr.uz", "tovar.uz",
  "kmall.uz", "sierra.uz", "korzinka.uz", "makromarket.uz",
  "ishonch.uz", "ideastore.uz", "idea.uz", "creditasia.uz",
  "elmakon.uz", "radius.uz", "macbro.uz", "arenamarkaz.uz", "goodzone.uz", "joybox.uz",
  "stroycenter.uz", "dombrabotnik.uz", "mebel.uz", "home24.uz", "karcher.uz",
  "terrapro.uz", "urbanstore.uz", "sportmaster.uz", "redtag.uz", "extremal-shop.uz", "paypo.uz",
  "farq.uz", "watchz.tech", "alijahon.uz",
  "market.yandex.uz", "yandex.uz",
  "autotuning.uz", "shina.uz", "avtoelon.uz",
  "beemarket.uz", "artel.uz",
];

export const ALLOWED_ECOMMERCE_STORES: Record<string, { name: string; badge: string; domain: string; location?: string }> = {
  // 1. O'zbekiston platformalari
  "uzum.uz": { name: "Uzum Market", badge: "Tezkor yetkazish", domain: "uzum.uz", location: "O‘zbekiston" },
  "wildberries.uz": { name: "Wildberries UZ", badge: "Keng tanlov", domain: "wildberries.uz", location: "O‘zbekiston" },
  "olcha.uz": { name: "Olcha", badge: "Ishonchli do‘kon", domain: "olcha.uz", location: "O‘zbekiston" },
  "sello.uz": { name: "Sello", badge: "Yetkazib berish", domain: "sello.uz", location: "O‘zbekiston" },
  "asaxiy.uz": { name: "Asaxiy", badge: "Yetkazib berish", domain: "asaxiy.uz", location: "O‘zbekiston" },
  "alifshop.uz": { name: "Alif Shop", badge: "Nasiya savdo", domain: "alifshop.uz", location: "O‘zbekiston" },
  "glotr.uz": { name: "Glotr", badge: "B2B/B2C", domain: "glotr.uz", location: "O‘zbekiston" },
  "tovar.uz": { name: "Tovar.uz", badge: "O‘zbekiston", domain: "tovar.uz", location: "O‘zbekiston" },
  "kmall.uz": { name: "Kmall", badge: "Onlayn savdo", domain: "kmall.uz", location: "O‘zbekiston" },
  "sierra.uz": { name: "Sierra", badge: "Chakana savdo", domain: "sierra.uz", location: "O‘zbekiston" },
  "korzinka.uz": { name: "Korzinka", badge: "Supermarket", domain: "korzinka.uz", location: "O‘zbekiston" },
  "makromarket.uz": { name: "Makro", badge: "Supermarket", domain: "makromarket.uz", location: "O‘zbekiston" },

  // 2. Maishiy texnika va elektronika tarmoqlari
  "texnomart.uz": { name: "Texnomart", badge: "Muddatli to‘lov", domain: "texnomart.uz", location: "O‘zbekiston" },
  "mediapark.uz": { name: "MediaPark", badge: "Keng tarmoq", domain: "mediapark.uz", location: "O‘zbekiston" },
  "ishonch.uz": { name: "Ishonch", badge: "Keng tarmoq", domain: "ishonch.uz", location: "O‘zbekiston" },
  "ideastore.uz": { name: "Idea Store", badge: "Rasmiy diler", domain: "ideastore.uz", location: "O‘zbekiston" },
  "idea.uz": { name: "Idea", badge: "Mavjud", domain: "idea.uz", location: "O‘zbekiston" },
  "creditasia.uz": { name: "Credit Asia", badge: "Kafolatli", domain: "creditasia.uz", location: "O‘zbekiston" },
  "elmakon.uz": { name: "Elmakon", badge: "Rasmiy do‘kon", domain: "elmakon.uz", location: "O‘zbekiston" },
  "radius.uz": { name: "Radius", badge: "Tezkor", domain: "radius.uz", location: "O‘zbekiston" },
  "macbro.uz": { name: "MacBro", badge: "Original", domain: "macbro.uz", location: "O‘zbekiston" },
  "arenamarkaz.uz": { name: "Arena Markaz", badge: "Rasmiy", domain: "arenamarkaz.uz", location: "O‘zbekiston" },
  "goodzone.uz": { name: "Goodzone", badge: "Ishonchli do‘kon", domain: "goodzone.uz", location: "O‘zbekiston" },
  "joybox.uz": { name: "Joybox", badge: "Tezkor xarid", domain: "joybox.uz", location: "O‘zbekiston" },

  // 3. Qurilish, mebel va uy-ro'zg'or
  "stroycenter.uz": { name: "Stroy Center", badge: "Qurilish mollari", domain: "stroycenter.uz", location: "O‘zbekiston" },
  "dombrabotnik.uz": { name: "Dombrabotnik", badge: "Uy mollari", domain: "dombrabotnik.uz", location: "O‘zbekiston" },
  "mebel.uz": { name: "Mebel.uz", badge: "Mebel", domain: "mebel.uz", location: "O‘zbekiston" },
  "home24.uz": { name: "Home24", badge: "Uy anjomlari", domain: "home24.uz", location: "O‘zbekiston" },
  "karcher.uz": { name: "Kärcher", badge: "Nemis sifati", domain: "karcher.uz", location: "O‘zbekiston" },

  // 4. Kiyim-kechak va sport
  "terrapro.uz": { name: "Terra Pro", badge: "Brend kiyim", domain: "terrapro.uz", location: "O‘zbekiston" },
  "urbanstore.uz": { name: "Urban Store", badge: "Moda", domain: "urbanstore.uz", location: "O‘zbekiston" },
  "sportmaster.uz": { name: "Sportmaster", badge: "Sport mahsulotlari", domain: "sportmaster.uz", location: "O‘zbekiston" },
  "redtag.uz": { name: "REDTAG", badge: "Kiyim-kechak", domain: "redtag.uz", location: "O‘zbekiston" },
  "extremal-shop.uz": { name: "Extremal Shop", badge: "Turizm va sport", domain: "extremal-shop.uz", location: "O‘zbekiston" },
  "paypo.uz": { name: "Paypo", badge: "Paypoqlar", domain: "paypo.uz", location: "O‘zbekiston" },
  "farq.uz": { name: "Farq.uz", badge: "Narx taqqoslash", domain: "farq.uz", location: "O‘zbekiston" },
  "watchz.tech": { name: "Watchz.tech", badge: "Original soatlar", domain: "watchz.tech", location: "O‘zbekiston" },
  "alijahon.uz": { name: "Alijahon", badge: "O‘zbekiston", domain: "alijahon.uz", location: "O‘zbekiston" },
  "market.yandex.uz": { name: "Yandex Market", badge: "Tezkor yetkazish", domain: "market.yandex.uz", location: "O‘zbekiston" },

  // 5. Avto, shina va maxsus texnika
  "autotuning.uz": { name: "Autotuning", badge: "Avto tovarlar", domain: "autotuning.uz", location: "O‘zbekiston" },
  "shina.uz": { name: "Shina.uz", badge: "Original shinalar", domain: "shina.uz", location: "O‘zbekiston" },
  "avtoelon.uz": { name: "Avtoelon", badge: "Yangi ehtiyot qismlar", domain: "avtoelon.uz", location: "O‘zbekiston" },

  // 6. Qo'shimcha maishiy texnika do'konlari
  "beemarket.uz": { name: "BeeMarket", badge: "Maishiy texnika", domain: "beemarket.uz", location: "O‘zbekiston" },
  "artel.uz": { name: "Artel", badge: "Rasmiy ishlab chiqaruvchi", domain: "artel.uz", location: "O‘zbekiston" },
};

/**
 * 🇺🇿 Qidiruv so'zidan viloyat va shahar nomlarini tozalash (SEPARATE CONTEXT FROM QUERY - V16.0)
 * Qidiruv so'ziga viloyat nomi qo'shilsa milliy do'konlardagi tovarlar topilmay qoladi.
 */
export function stripRegionFromQuery(query: string): string {
  if (!query) return '';
  const regions = [
    'toshkent shahri', 'toshkent viloyati', 'toshkent shaxri', 'toshkent sh.', 'toshkent',
    'xorazm viloyati', 'xorazm',
    'samarqand viloyati', 'samarqand',
    'buxoro viloyati', 'buxoro',
    'andijon viloyati', 'andijon',
    "farg'ona viloyati", 'fargona viloyati', "farg'ona", 'fargona',
    'namangan viloyati', 'namangan',
    'qashqadaryo viloyati', 'qashqadaryo',
    'surxondaryo viloyati', 'surxondaryo',
    'jizzax viloyati', 'jizzax',
    'sirdaryo viloyati', 'sirdaryo',
    'navoiy viloyati', 'navoiy',
    "qoraqalpog'iston", 'qoraqalpogiston',
    'viloyati', 'shahri'
  ];
  let cleaned = query;
  for (const reg of regions) {
    const re = new RegExp(`\\b${reg}\\b`, 'gi');
    cleaned = cleaned.replace(re, ' ');
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

export const KNOWN_UZBEK_STORES: Record<string, string> = {
  'asaxiy.uz': 'Asaxiy',
  'mediapark.uz': 'Mediapark',
  'texnomart.uz': 'Texnomart',
  'idea.uz': 'Idea',
  'uzum.uz': 'Uzum Market',
  'olcha.uz': 'Olcha',
  'elmakon.uz': 'Elmakon',
  'tezz.uz': 'Tezz.uz',
  'ikarvon.uz': 'IKarvon',
};

/**
 * 🇺🇿 3.2. Taksonomiya va Negativ Filtrlar Lug'ati (Category Rules)
 */
export interface CategoryRule {
  key: string;
  name: string;
  required_tokens: string[];
  forbidden_tokens: string[];
  min_price: number;
  max_price: number;
  monthly_kwh_est: number;
  regional_insight: Record<string, string>;
}

export const CATEGORY_RULES: Record<string, CategoryRule> = {
  "elektr_choynak": {
    key: "elektr_choynak",
    name: "Elektr choynak",
    required_tokens: ["choynak", "kettle", "термопот", "samovar", "tefal"],
    forbidden_tokens: [
      "naushnik", "headphone", "airpods", "klaviatura", "mouse", 
      "televizor", "smart tv", "kabel", "chexol", "plita", "filtr",
      "headset", "quloqchin", "telefon", "noutbuk"
    ],
    min_price: 80_000,
    max_price: 4_000_000,
    monthly_kwh_est: 18,
    regional_insight: {
      "Toshkent": "Toshkentning qattiq suvi uchun zanglamas po‘lat ten (SUS 304) va quruq qaynashdan avto-o‘chish tizimi shart.",
      "Xorazm": "Sho‘r suv sharoitida zanglamaydigan yopiq diskli isitgich va oson tozalanuvchi metall filtr zarur.",
      "default": "Avtomatik o‘chish va zanglamas po‘lat korpus xizmat muddatini uzaytiradi."
    }
  },
  "konditsioner": {
    key: "konditsioner",
    name: "Konditsioner",
    required_tokens: ["konditsioner", "кондиционер", "split", "inverter", "btu", "сплит"],
    forbidden_tokens: [
      "pult", "kronshteyn", "freon", "truba", "filtr", "chexol", 
      "naushnik", "headset", "choynak", "televizor"
    ],
    min_price: 2_500_000,
    max_price: 60_000_000,
    monthly_kwh_est: 150,
    regional_insight: {
      "Xorazm": "Xorazmning +45°C gacha issiq iqlimi va sho‘r havosi uchun T3 tropik kompressor hamda Gold Fin/Blue Fin korroziyaga qarshi qoplama talab etiladi.",
      "Toshkent": "Tarmoq kuchlanishi o‘ynashiga qarshi past kuchlanishda (160V-260V) barqaror ishlovchi inverter kompressor maqbul.",
      "default": "Inverter texnologiyasi oddiy modellarga nisbatan oyiga 35-40% elektrni tejaydi."
    }
  },
  "televizor": {
    key: "televizor",
    name: "Televizor",
    required_tokens: ["televizor", "tv", "телевизор", "smart tv", "oled", "qled", "uhd"],
    forbidden_tokens: [
      "pult", "chexol", "kronshteyn", "kabel", "tyuner", "naushnik", 
      "headphone", "choynak"
    ],
    min_price: 900_000,
    max_price: 80_000_000,
    monthly_kwh_est: 25,
    regional_insight: {
      "Toshkent": "Kuchlanish tebranishiga chidamli quvvat bloki (100-240V) va Smart TV Android/Google TV platformasi tavsiya etiladi.",
      "default": "4K UltraHD Smart TV o‘rtacha 90-110 Vt quvvat sarflaydi."
    }
  },
  "muzlatgich": {
    key: "muzlatgich",
    name: "Muzlatgich / Sovutkich",
    required_tokens: ["muzlatgich", "sovutkich", "xolodilnik", "холодильник", "морозильник", "no frost"],
    forbidden_tokens: ["kompressor", "freon", "polka", "termostat", "pult", "naushnik", "choynak"],
    min_price: 1_800_000,
    max_price: 35_000_000,
    monthly_kwh_est: 24,
    regional_insight: {
      "Xorazm": "Yuqori yozgi haroratda ST/T iqlim sinfiga ega, No Frost tizimi bilan jihozlangan model zarur.",
      "default": "Inverter kompressorli No Frost sovutkich elektr energiyasini 30% tejaydi."
    }
  },
  "kir_yuvish": {
    key: "kir_yuvish",
    name: "Kir yuvish mashinasi",
    required_tokens: ["kir yuvish", "стиральн", "kir mashina", "avtomat", "washing"],
    forbidden_tokens: ["shlang", "motor", "remont", "zapchast", "poroshok", "naushnik"],
    min_price: 2_000_000,
    max_price: 25_000_000,
    monthly_kwh_est: 20,
    regional_insight: {
      "Toshkent": "Qattiq suv sharoitida qizdirgich tenini seramika himoya qoplamali modellar ko‘p yil xizmat qiladi.",
      "Xorazm": "Past suv bosimida ham ishlay oluvchi pompa va zanglamas baraban zarur.",
      "default": "Inverter Direct Drive motor A+++ energiya samaradorligini ta'minlaydi."
    }
  },
  "chinni_idishlar": {
    key: "chinni_idishlar",
    name: "Chinni va oshxona idishlari",
    required_tokens: ["chashka", "idish", "serviz", "piyola", "tarelka", "likopcha", "choynak", "nabor", "farfor", "chinni", "qozon", "tova", "lagan", "tovoq"],
    forbidden_tokens: [
      "naushnik", "headphone", "headset", "quloqchin", "telefon", "noutbuk", 
      "smartfon", "televizor", "konditsioner", "klaviatura", "mouse", "chexol", "kabel", "earbuds"
    ],
    min_price: 25_000,
    max_price: 5_000_000,
    monthly_kwh_est: 0,
    regional_insight: {
      "default": "Yuqori haroratda pishirilgan keramik va chinni idishlar issiqlikni uzoq saqlaydi, mikroto‘lqinli pechga mos va emal qoplamasi qattiq suvda ham darz ketmaydi."
    }
  },
  "oshxona_anjomlari": {
    key: "chinni_idishlar",
    name: "Oshxona anjomlari",
    required_tokens: ["chashka", "idish", "serviz", "piyola", "tarelka", "likopcha", "farfor", "chinni", "qozon", "tova", "lagan", "tovoq"],
    forbidden_tokens: [
      "naushnik", "headphone", "headset", "quloqchin", "telefon", "noutbuk", 
      "smartfon", "televizor", "konditsioner", "klaviatura", "mouse"
    ],
    min_price: 25_000,
    max_price: 5_000_000,
    monthly_kwh_est: 0,
    regional_insight: {
      "default": "Zarbalarga chidamli va oziq-ovqat xavfsizligi standartlariga to'liq javob beradi."
    }
  },
  "oshxona_idishlari": {
    key: "chinni_idishlar",
    name: "Oshxona idishlari",
    required_tokens: ["chashka", "idish", "serviz", "piyola", "tarelka", "likopcha", "choynak", "nabor", "farfor", "chinni", "qozon", "tova"],
    forbidden_tokens: [
      "naushnik", "headphone", "headset", "quloqchin", "telefon", "noutbuk", 
      "smartfon", "televizor", "konditsioner", "klaviatura", "mouse", "chexol"
    ],
    min_price: 25_000,
    max_price: 5_000_000,
    monthly_kwh_est: 0,
    regional_insight: {
      "default": "Yuqori haroratda pishirilgan keramik va chinni idishlar issiqlikni uzoq saqlaydi va emal qoplamasi qattiq suvda ham darz ketmaydi."
    }
  },
  "telefon": {
    key: "telefon",
    name: "Smartfonlar va telefonlar",
    required_tokens: ["telefon", "smartfon", "iphone", "samsung", "redmi", "xiaomi", "honor", "vivo", "oppo", "galaxy", "realme"],
    forbidden_tokens: ["chexol", "steklo", "shnur", "kabel", "konditsioner", "muzlatgich", "choynak"],
    min_price: 500_000,
    max_price: 25_000_000,
    monthly_kwh_est: 2,
    regional_insight: {
      "default": "O'zbekiston hududida IMEI ro'yxatidan o'tgan (Uztel rasmiy) va 1 yil rasmiy kafolatga ega modellar tavsiya etiladi."
    }
  },
  "noutbuk": {
    key: "noutbuk",
    name: "Noutbuklar va kompyuterlar",
    required_tokens: ["noutbuk", "laptop", "kompyuter", "macbook", "lenovo", "asus", "hp", "acer", "dell", "thinkpad", "victus", "tuf"],
    forbidden_tokens: ["chexol", "sumka", "mouse", "sichqoncha", "konditsioner", "muzlatgich", "choynak"],
    min_price: 2_000_000,
    max_price: 45_000_000,
    monthly_kwh_est: 10,
    regional_insight: {
      "default": "Rasmiy servis markazi mavjud va kuchlanish tebranishlariga chidamli quvvatlagichli modellar ma'qul."
    }
  },
  "apparel": {
    key: "apparel",
    name: "Kiyim-kechak va poyabzal",
    required_tokens: [],
    forbidden_tokens: ["telefon", "noutbuk", "televizor", "konditsioner", "muzlatgich", "kompressor"],
    min_price: 1_000,
    max_price: 50_000_000,
    monthly_kwh_est: 0,
    regional_insight: {
      "default": "O‘lcham, mato tarkibi (paxta/sintetika) va yetkazib berish shartlariga e’tibor bering."
    }
  },
  "boshqa": {
    key: "boshqa",
    name: "Mahsulot",
    required_tokens: [],
    forbidden_tokens: [],
    min_price: 1_000,
    max_price: 100_000_000,
    monthly_kwh_est: 0,
    regional_insight: {
      "default": "Rasmiy kafolat va tezkor yetkazib berish shartlariga e'tibor qarating."
    }
  }
};

/**
 * So'rovdan kategoriya kalitini aniqlash
 */
export function detectCategoryKey(query?: string, categoryHint?: string | null): string {
  // Avval texnika turi: "samsung muzlatgich" brend tufayli telefon deb topilmasin
  const byType = parseQueryType(query || '').type;
  if (byType) {
    const legacy: Record<string, string> = {
      fridge: 'muzlatgich', freezer: 'muzlatgich', washing: 'kir_yuvish', tv: 'televizor', ac: 'konditsioner',
      kettle: 'elektr_choynak', smartphone: 'telefon', laptop: 'noutbuk', computer: 'noutbuk',
    };
    return legacy[byType.key] || 'boshqa';
  }
  const text = `${query || ''} ${categoryHint || ''}`.toLowerCase();
  if (/\b(telefon|smartfon|iphone|samsung|galaxy|redmi|xiaomi|honor|vivo|oppo|realme|pixel)\b/i.test(text)) {
    return 'telefon';
  }
  if (/\b(noutbuk|laptop|kompyuter|macbook|komp|asus|lenovo|hp|acer|dell|thinkpad|victus|tuf)\b/i.test(text)) {
    return 'noutbuk';
  }
  if (/\b(choynak|kettle|термопот|samovar)\b/i.test(text) && !/\b(chashka|serviz|piyola|likopcha|likopchalar|tarelka)\b/i.test(text)) {
    return 'elektr_choynak';
  }
  if (/\b(kondits|kandits|split|inverter|btu)\b/i.test(text)) {
    return 'konditsioner';
  }
  if (/\b(tv|televiz|smart\s*tv|oled|qled)\b/i.test(text)) {
    return 'televizor';
  }
  if (/\b(muzlat|sovut|xolod|мороз)\b/i.test(text)) {
    return 'muzlatgich';
  }
  if (/\b(kir\s*mash|kir\s*yuvish|stiralk|washing)\b/i.test(text)) {
    return 'kir_yuvish';
  }
  if (/\b(chashka|idish|serviz|piyola|tarelka|likopcha|likopchalar|lagan|tovoq|farfor|chinni|qozon|tova)\b/i.test(text)) {
    return 'chinni_idishlar';
  }
  if (/\b(paypoq|noski|носки|socks|kurtka|krossovka|futbolka|shim|ko'ylak|kiyim|tufli|botinka|kepka|shapka|krasovka)\b/i.test(text)) {
    return 'apparel';
  }
  if (categoryHint && CATEGORY_RULES[categoryHint]) {
    return categoryHint;
  }
  return 'boshqa'; // ❌ NEVER default to 'konditsioner'!
}

// Gallyutsinatsiya va chet el platformalarini chetlatish uchun stop-so'zlar
const STOP_WORDS = [
  'tent', 'cabin', 'guitar', 'amp', 'palatka', 'kurtka', 'palto',
  'ebay', 'qvc', 'walmart', 'amazon', 'aliexpress', 'alibaba',
  'chexol', 'zapchast', 'zapchasti', 'shnur', 'motor', 'remont',
  'qopqoq', 'batareya almashtirish'
];

/**
 * 🚫 Blog, maqola, forum va obzorlarni qat'iy chetlatish kalit so'zlari
 */
export const BLOG_AND_ARTICLE_KEYWORDS = [
  'maqola', 'blog', 'yangiliklar', 'qanday tanlash', 'haqida ma\'lumot',
  'maslahat', 'ko\'rsatma', 'obzor', 'sharh', 'forum', 'wikipedia', 'habar',
  'qanday ishlaydi', 'foydali maslahat', 'reiting', 'top-10', 'top 10', 'tarixi',
  'qoidalari', 'usullari', 'arxiv'
];

/**
 * 🚫 Idish-tovoqlar so'ralganda qat'iy chetlatilishi lozim bo'lgan texnika kalit so'zlari
 */
export const FORBIDDEN_KEYWORDS_FOR_DISHWARE = [
  'naushnik', 'headphone', 'headset', 'quloqchin', 'telefon', 'noutbuk', 
  'smartfon', 'televizor', 'konditsioner', 'monoblok', 'kir yuvish', 'muzlatgich'
];

/**
 * So'rov oshxona idishlariga tegishli ekanligini tekshirish
 */
export function isDishwareQuery(query?: string, category?: string | null): boolean {
  const text = `${query || ''} ${category || ''}`.toLowerCase();
  return /\b(chashka|chashkalar|idish|idishlar|serviz|choynak|piyola|piyolalar|tarelka|tarelka|likopcha|likopchalar|lagan|tovoq|qozon|tova|vilka|qoshiq|pichoq|kostryulya|farfor|keramika|keramik|stakan|bokal|choy\s*idish|oshxona\s*idish|krujka|choy\s*to'plami|chinni|chinni_idishlar|oshxona_anjomlari)\b/i.test(text);
}

/**
 * 🏷️ 1. Kategoriyaga sezgir yorliqlar (Category-Aware Badges - V7.0)
 * Chinni idishlarga energiya tejamkorligi aslo yozilmaydi!
 */
export function getCategoryBadges(categoryKey: string, itemTitle: string): string[] {
  const title = (itemTitle || "").toLowerCase();
  const cat = (categoryKey || "").toLowerCase();
  
  if (cat.includes("chinni") || cat.includes("idish") || cat.includes("oshxona") || isDishwareQuery(title, cat)) {
    const badges = ["Oziq-ovqat xavfsizligi sertifikati"];
    if (title.includes("chinni") || title.includes("farfor")) {
      badges.push("Sifatli chinni");
    } else {
      badges.push("Zarbalarga chidamli chinni");
    }
    if (title.includes("pasabahce") || title.includes("shisha")) {
      badges.push("Zarbalarga chidamli shisha");
    }
    badges.push("Mikroto'lqinli pechga mos");
    badges.push("Idish yuvish mashinasiga mos");
    return badges;
  }
  
  if (cat === "elektr_choynak" || title.includes("choynak") || title.includes("kettle")) {
    return ["Avtomatik o'chish tizimi", "Yashirin qizdirish diski", "Qasmoqqa qarshi filtr"];
  }
  
  if (cat === "konditsioner" || title.includes("konditsioner") || title.includes("inverter")) {
    return ["A+++ Inverter", "R32 freon xavfsiz", "3 yil kafolat"];
  }

  if (cat === "televizor" || title.includes("tv") || title.includes("smart")) {
    return ["Smart TV", "4K UltraHD"];
  }

  if (cat === "telefon" || /telefon|smartfon|iphone|samsung|galaxy|redmi|xiaomi|honor/i.test(title)) {
    return ["Rasmiy IMEI ro'yxatdan o'tgan", "1 yil kafolat", "Original qadoq"];
  }

  if (cat === "noutbuk" || /noutbuk|laptop|kompyuter|macbook|asus|lenovo|hp|acer/i.test(title)) {
    return ["Kuchli protsessor", "SSD xotira"];
  }

  return ["Rasmiy do'kon kafolati"];
}

/**
 * 🚫 2. Qat'iy do'kon va rasm filtri (Hardened Sanitize V7.0)
 */
export const FORBIDDEN_IMAGE_PATTERNS = [
  "headphone", "naushnik", "earphone", "mouse", "keyboard", 
  "klaviatura", "gadget", "smartwatch", "banner", "logo", "promo",
  "earbuds", "cable", "chexol", "airpods"
];

/**
 * 🛡️ The Absolute Gatekeeper: Agregator API natijalarini qat'iy tekshiruvchi filtr
 */
export function isStrictValidProduct(item: any, categoryKey: string): boolean {
  if (!item) return false;

  // A. Do'kon nomi tekshiruvi: google.com, youtube.com, olx.uz, yandex.uz, birbir.uz, soff.uz, science kabi ruxsatsiz axlat domenlar 100% bloklansin
  const store = (item.source || item.store_name || item.store || "").toLowerCase();
  const link = (item.link || item.product_link || "").toLowerCase();
  
  const FORBIDDEN_DOMAINS = [
    "google", "youtube", "olx", "yandex", "birbir", "prom.uz", 
    "torg.uz", "aliexpress", "amazon", "ebay", "facebook", "instagram",
    "soff.uz", "science", "global-science-review"
  ];
  if (FORBIDDEN_DOMAINS.some(d => store.includes(d) || link.includes(d))) {
    return false;
  }

  // Faqat ruxsat etilgan rasmiy do'konlar (30+ Whitelist - V16.0)
  const isAllowedStore = ALLOWED_DOMAINS.some(d => {
    const rootName = d.replace(/\.uz|\.com/g, '');
    return link.includes(d) || store.includes(d) || store.includes(rootName);
  }) ||
    Object.keys(ALLOWED_ECOMMERCE_STORES).some(domain => {
      const meta = ALLOWED_ECOMMERCE_STORES[domain];
      return link.includes(domain) || store.includes(domain) || store.includes(meta.name.toLowerCase());
    });
  // Oq ro'yxatda yo'q do'kon endi rad etilmaydi — faqat reytingda pastga tushadi (isTrustedStore)
  item.__trusted = isAllowedStore;

  // B. Narx tekshiruvi: "Bozor narxida", narxsiz, kelishilgan yoki 0 so'm bo'lsa darhol chetlatiladi
  let rawPrice = String(item.price || "").toLowerCase();
  if (!rawPrice || rawPrice.includes("bozor") || rawPrice.includes("kelishilgan") || rawPrice.includes("narxi yo'q") || rawPrice.includes("tekshiring")) {
    const fromSnippet = extractPriceFromText(item.snippet || "");
    if (fromSnippet) {
      item.price = `${fromSnippet} so‘m`;
      rawPrice = item.price;
    } else {
      return false;
    }
  }

  const priceNum = parseUzbekPrice(item.price);
  if (!priceNum || priceNum <= 0) {
    return false;
  }

  // C. Rasm tekshiruvi: Agar idish qidirilganda rasm nomida yoki URL'ida elektronika so'zlari bo'lsa
  const isDish = categoryKey === "oshxona_anjomlari" || categoryKey === "chinni_idishlar" || categoryKey === "oshxona_idishlari" || isDishwareQuery(item.title, categoryKey);
  const imgUrl = (item.image || item.thumbnail || item.serpapi_thumbnail || "").toLowerCase();
  const title = (item.title || "").toLowerCase();

  if (isDish) {
    if (FORBIDDEN_IMAGE_PATTERNS.some(pat => imgUrl.includes(pat) || title.includes(pat))) {
      return false; // Naushnik rasmlari shu yerda o'chiriladi!
    }
  }

  return true;
}

/** Do'kon oq ro'yxatdami (reyting uchun) */
export function isTrustedStore(item: { source?: string; link?: string; directUrl?: string }): boolean {
  const store = (item.source || '').toLowerCase();
  const link = `${item.link || ''} ${item.directUrl || ''}`.toLowerCase();
  if (/^hamkor|maxprofit|olcha|asaxiy/.test(store) || link.startsWith('tel:')) return true;
  return ALLOWED_DOMAINS.some((d) => link.includes(d) || store.includes(d) || store.includes(d.split('.')[0]));
}

/**
 * Matndan O'zbekiston narxlarini aniqlash (so'm, сум, uzs)
 */
export function extractPriceFromText(text: string): number | null {
  if (!text) return null;
  const match = text.match(/(\d{1,3}(?:[\s.,]\d{3})+(?:\s*(?:so['’`]?m|сум|uzs))?|\d{4,9}\s*(?:so['’`]?m|сум|uzs))/i);
  if (match) {
    const rawDigits = match[1].replace(/[^\d]/g, '');
    const num = parseInt(rawDigits, 10);
    if (!isNaN(num) && num >= 1000 && num <= 100000000) {
      return num;
    }
  }
  return null;
}

/**
 * 🛡️ 3.3. Qat'iy Validatsiya: Narxni tahlil qilish (parse_uzbek_price)
 */
export function parseUzbekPrice(rawVal: any): number | null {
  if (!rawVal) return null;
  const valStr = String(rawVal).toLowerCase().trim();

  // Bozor narxida, narx ko'rsatilmagan kabi holatlarni rad etish
  if (['bozor narxida', 'kelishilgan', "narxi yo'q", "narx ko'rsatilmagan", 'mavjud emas', "do'kondan tekshiring", "narxni do‘kondan tekshiring"].some(x => valStr.includes(x))) {
    return null;
  }

  const fromText = extractPriceFromText(valStr);
  if (fromText) return fromText;

  const cleaned = valStr.replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const num = parseInt(cleaned, 10);
  // Faqat haqiqiy narxga o'xshash qiymat: qisqa matn va 1 000 so'mdan katta son.
  // Aks holda sarlavhadagi o'lcham ("55 dyuym") yoki uzun matndagi tasodifiy raqamlar narx bo'lib qoladi.
  if (isNaN(num) || num < 1000 || num > 5_000_000_000 || valStr.length > 40) return null;
  return num;
}

/**
 * 🛡️ 3.3. Qat'iy Validatsiya: Rasm tekshiruvi (validate_image_url)
 */
export function validateImageUrl(url: string, title: string, forbiddenKeywords: string[]): boolean {
  if (!url || !url.startsWith('http')) {
    return false;
  }

  const lowerUrl = url.toLowerCase();
  // Placeholder va dummy rasmlarni bloklash
  if (['placeholder', 'default', 'no-image', 'empty', 'avatar', 'blank', 'notfound'].some(x => lowerUrl.includes(x))) {
    return false;
  }

  // Rasm nomida boshqa kategoriya nomi kelsa bloklash (masalan choynakda headphone.jpg)
  if (forbiddenKeywords.some(badWord => lowerUrl.includes(badWord.toLowerCase()))) {
    return false;
  }

  return true;
}

/**
 * Joriy O'zbekiston tariflari bo'yicha energiya sarfi va oylik xarajat hisobi
 * Bazaviy ijtimoiy norma: 1 kVt/soat = 450 so'm (200 kVt gacha)
 */
export function calculateEnergyMetrics(categoryKey: string) {
  const rule = CATEGORY_RULES[categoryKey] || CATEGORY_RULES['boshqa'] || { monthly_kwh_est: 0 };
  const monthlyKwh = rule.monthly_kwh_est || 0;
  const tariffPerKwh = 450; // so'm/kVt (O'zbekiston 2024-2026 joriy bazaviy tarifi)
  const monthlyCostUzs = monthlyKwh * tariffPerKwh;

  return {
    monthlyKwh,
    monthlyCostUzs,
    tariffPerKwh
  };
}

/**
 * 🛡️ Strict Query Sanitizer va Kategoriya Nazorati (Directive v6.0 Checklist)
 */
export function validateProductCategory(
  query: string,
  productTitle: string,
  snippet?: string,
  expectedCategory?: string
): boolean {
  const qLower = (query || '').toLowerCase();
  const titleLower = (productTitle || '').toLowerCase();
  const snipLower = (snippet || '').toLowerCase();
  const allLower = `${titleLower} ${snipLower}`;

  // 1. Blog, maqola, sharh va yangiliklarni qat'iy bloklash
  if (BLOG_AND_ARTICLE_KEYWORDS.some(kw => titleLower.includes(kw))) {
    return false;
  }

  // 2. Chashka, idish, serviz so'ralganda:
  if (isDishwareQuery(qLower, expectedCategory)) {
    // Agar texnika so'zlari bo'lsa darhol kesib tashlash!
    if (FORBIDDEN_KEYWORDS_FOR_DISHWARE.some(fk => allLower.includes(fk))) {
      return false; // Bu mahsulotni tashlab yubor!
    }
    // Sarlavhada idish yoki oshxona elementi bo'lishi shart
    const hasDishWord = /\b(chashka|idish|serviz|choynak|piyola|tarelka|qozon|tova|krujka|farfor|keramik|stakan|bokal|choy|to'plam|oshxona|nabor|likopcha)\b/i.test(allLower);
    if (!hasDishWord) {
      return false;
    }
  }

  // 3. Monoblok so'ralganda faqat monoblok va PC modellar
  if (qLower.includes('monoblok')) {
    if (titleLower.includes('televizor') && !titleLower.includes('monoblok')) return false;
    if (titleLower.includes('quloqchin') || titleLower.includes('headset')) return false;
  }

  return true;
}

/**
 * 🛡️ 3.3. Qat'iy Validatsiya Dvigateli (Deterministic Guardrail Code - Texnik Topshiriq)
 */
export function sanitizeAggregatedResults(
  rawSerpItems: any[], 
  categoryKey: string,
  targetRegion: string = 'Toshkent'
): SerpProductItem[] {
  const rule = CATEGORY_RULES[categoryKey] || CATEGORY_RULES['boshqa'];
  if (!rule) return [];

  const cleanResults: SerpProductItem[] = [];
  const seenTitles = new Set<string>();
  const energy = calculateEnergyMetrics(categoryKey);
  const regInsight = rule.regional_insight[targetRegion] || rule.regional_insight['default'];

  for (const item of rawSerpItems) {
    const title = (item.title || '').trim();
    if (!title || seenTitles.has(title.toLowerCase())) continue;

    const snippet = (item.snippet || '').trim();
    const link = item.link || item.product_link || '';
    const img = item.thumbnail || item.serpapi_thumbnail || item.image || (item.pagemap?.cse_image?.[0]?.src) || '';
    const sourceStr = (item.source || '').toLowerCase();
    const fullContent = `${title} ${snippet}`.toLowerCase();

    // 1. Do'kon tekshiruvi: faqat ruxsat etilgan do'konlar (ALLOWED_ECOMMERCE_STORES)
    let matchedStore: { name: string; badge: string; domain: string } | null = null;
    for (const [domain, meta] of Object.entries(ALLOWED_ECOMMERCE_STORES)) {
      if (link.toLowerCase().includes(domain) || sourceStr.includes(domain) || sourceStr.includes(meta.name.toLowerCase())) {
        matchedStore = meta;
        break;
      }
    }
    if (!matchedStore) {
      continue;
    }

    // 2. Taqiqlangan so'zlar tekshiruvi (Anti-Mismatch)
    if (rule.forbidden_tokens.length > 0 && rule.forbidden_tokens.some(neg => fullContent.includes(neg.toLowerCase()))) {
      continue;
    }

    // 3. Majburiy tovar belgilari mavjudligi (faqat agar kategoriya uchun belgilangan bo'lsa)
    if (rule.required_tokens.length > 0 && !rule.required_tokens.some(req => fullContent.includes(req.toLowerCase()))) {
      continue;
    }

    // 4. Narxni qat'iy tahlil qilish
    const priceNum = parseUzbekPrice(item.price || item.snippet);
    if (!priceNum) {
      continue;
    }
    if (priceNum < rule.min_price || priceNum > rule.max_price) {
      continue;
    }

    // 5. Rasm validatsiyasi
    if (!validateImageUrl(img, title, rule.forbidden_tokens)) {
      continue;
    }

    seenTitles.add(title.toLowerCase());

    cleanResults.push({
      id: generateUniqueId(),
      title: title.slice(0, 70),
      price: `${priceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`,
      priceNumber: priceNum,
      source: matchedStore.name,
      storeBadge: matchedStore.badge,
      link,
      thumbnail: img,
      images: [img],
      snippet: snippet.slice(0, 120),
      region: targetRegion,
      keySpecs: extractKeySpecs(title, snippet, categoryKey),
      monthlyKwh: energy.monthlyKwh,
      monthlyCostUzs: energy.monthlyCostUzs,
      roiVerdict: regInsight,
    });
  }

  // Narx bo'yicha saralash va eng sara 12 ta natijani ajratish
  cleanResults.sort((a, b) => (a.priceNumber || 0) - (b.priceNumber || 0));
  return cleanResults.slice(0, 12);
}

/**
 * Tasodifiy unikal ID generatsiyasi
 */
export function generateUniqueId(): string {
  return 'prod-' + Math.random().toString(36).substring(2, 9) + '-' + Date.now().toString(36);
}

/**
 * Linkdan do'kon nomini aniqlash (Directive v6.0: "Mahalliy do'kon" emas, aniq brend)
 */
export function extractDomainName(link: string): string {
  if (!link) return 'Uzum Market';
  const linkLower = link.toLowerCase();
  for (const [domain, name] of Object.entries(KNOWN_UZBEK_STORES)) {
    if (linkLower.includes(domain)) {
      return name;
    }
  }
  try {
    const u = new URL(link);
    const host = u.hostname.replace(/^www\./, '');
    const parts = host.split('.');
    if (parts.length > 0 && parts[0]) {
      return parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
    }
    return 'Uzum Market';
  } catch {
    return 'Uzum Market';
  }
}

/**
 * Matndan narxni aniqlash (Hech qanday "Bozor narxida" emas!)
 */
export function extractPriceFromSnippet(text?: string): string {
  if (!text) return 'Narxni do‘kondan tekshiring';
  const priceMatch = text.match(/(\d+[\d\s.,]*\s*(?:so[‘']?m|сум|\$|usd|uzs))/i);
  if (priceMatch) {
    return priceMatch[1].trim();
  }
  return 'Narxni do‘kondan tekshiring';
}

/**
 * Kategoriyaga mos ishonchli rasm helperi (Directive v6.0)
 */
export function getProductFallbackImage(category?: string, title?: string): string {
  const text = `${category || ''} ${title || ''}`.toLowerCase();
  
  // Elektr choynak (Kettle)
  if (text.includes('choynak') || text.includes('kettle') || text.includes('термопот') || text.includes('samovar')) {
    return 'https://images.unsplash.com/photo-1594212699903-ec8a3eca50f5?auto=format&fit=crop&w=800&q=80';
  }

  // Oshxona idishlari, chashka va servizlar
  if (isDishwareQuery(text, category)) {
    return 'https://images.unsplash.com/photo-1610701596007-11502861dcfa?auto=format&fit=crop&w=800&q=80';
  }
  if (text.includes('monoblok') || text.includes('all-in-one') || text.includes('all in one')) {
    return 'https://images.unsplash.com/photo-1547082299-de196ea013d6?auto=format&fit=crop&w=800&q=80';
  }
  if (text.includes('konditsioner') || text.includes('split') || text.includes('btu') || text.includes('ac')) {
    return 'https://images.unsplash.com/photo-1614633833026-06201a4034aa?auto=format&fit=crop&w=800&q=80';
  }
  if (text.includes('muzlat') || text.includes('sovut') || text.includes('xolod')) {
    return 'https://images.unsplash.com/photo-1584992236310-6edddc08acff?auto=format&fit=crop&w=800&q=80';
  }
  if (text.includes('kir') || text.includes('wash') || text.includes('стирал')) {
    return 'https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?auto=format&fit=crop&w=800&q=80';
  }
  if (text.includes('tv') || text.includes('televizor') || text.includes('smart')) {
    return 'https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?auto=format&fit=crop&w=800&q=80';
  }
  if (text.includes('noutbuk') || text.includes('laptop') || text.includes('kompyuter')) {
    return 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=800&q=80';
  }

  // Umumiy yoki kiyim-kechak uchun soxta qahva stakanlari berilmasin
  return '';
}

/**
 * Xususiyatlar ekstraktori (Specs generator)
 */
function extractKeySpecs(title: string, snippet?: string, category?: string): string[] {
  const specs: string[] = [];
  const text = `${title} ${snippet || ''}`.toLowerCase();

  // Agar idish yoki chashka bo'lsa
  if (isDishwareQuery(text, category)) {
    if (/keramik|chinn|farfor/i.test(text)) specs.push('Sifatli chinni / keramika');
    if (/6\s*kishi|serviz|to'plam|nabor/i.test(text)) specs.push('To‘liq to‘plam (Serviz)');
    if (/choynak|choy/i.test(text)) specs.push('Choy marosimi uchun');
    specs.push('Issiqlikka chidamli', 'Oson yuviladi va xavfsiz');
    return specs.slice(0, 3);
  }

  // RAM
  const ramMatch = text.match(/(\d+\s*(?:gb|гб)\s*(?:ram|tezkor|ddr\d?))/i) || text.match(/(\b\d+\s*(?:gb|гб)\b)/i);
  if (ramMatch && !ramMatch[0].toLowerCase().includes('ssd')) specs.push(`RAM: ${ramMatch[0].trim()}`);

  // SSD/HDD
  const ssdMatch = text.match(/(\d+\s*(?:gb|tb|тб|гб)\s*(?:ssd|hdd|xotira|nvme))/i);
  if (ssdMatch) specs.push(`Xotira: ${ssdMatch[0].trim()}`);

  // Diagonali / Ekran
  const screenMatch = text.match(/(\d+(?:\.\d+)?["”\s]*(?:duym|дюйм|inch|'))/i);
  if (screenMatch) specs.push(`Ekran: ${screenMatch[0].trim()}`);

  // Protsessor / GPU
  const cpuMatch = text.match(/(core\s*i[3579][\w-]*|ryzen\s*[3579][\w-]*|m[123]\s*pro|rtx\s*\d{4}|gtx\s*\d{4})/i);
  if (cpuMatch) specs.push(`Protsessor/GPU: ${cpuMatch[0].trim()}`);

  // Quvvat / Inverter / No Frost
  if (/inverter|инвертор/i.test(text)) specs.push('Tejamkor Inverter tizimi');
  if (/no frost|ноу фрост/i.test(text)) specs.push('No Frost avto-eritish');
  if (/smart\s*tv/i.test(text)) specs.push('Smart TV');
  if (/4k|uhd/i.test(text)) specs.push('4K UltraHD');

  return specs.slice(0, 3);
}

/**
 * 🛡️ Backend uchun Multi-Store Scraping, Himoya va Validation Kodi (v6.0)
 */
export function validateAndFilterProducts(
  rawResults: any[],
  expectedCategory?: string,
  targetRegion?: string,
  searchQuery?: string
): SerpProductItem[] {
  const cleanProducts: SerpProductItem[] = [];
  const queryLower = (searchQuery || expectedCategory || '').toLowerCase();
  const seenTitles = new Set<string>();
  const storeCounts: Record<string, number> = {};

  for (const item of rawResults) {
    const title = (item.title || '').trim();
    if (!title || seenTitles.has(title.toLowerCase())) continue;

    const titleLower = title.toLowerCase();
    const sourceLower = (item.source || '').toLowerCase();
    const link = item.link || item.product_link || '';
    const linkLower = link.toLowerCase();
    const snippetLower = (item.snippet || '').toLowerCase();
    const allText = `${titleLower} ${sourceLower} ${linkLower} ${snippetLower}`;

    // 1. Stop-word yoki chet el domenlarini qat'iy chetlatish
    if (STOP_WORDS.some(sw => allText.includes(sw))) {
      continue;
    }

    // 2. Qat'iy Kategoriya va Relevancy tekshiruvi (Directive v6.0)
    const isValidCategory = validateProductCategory(
      queryLower,
      title,
      item.snippet,
      expectedCategory
    );
    if (!isValidCategory) {
      continue;
    }

    // 3. Do'kon nomini aniqlash va O'zbekiston do'koniga bog'lash
    const storeName = extractDomainName(link || item.source);

    // Bir do'kondan ko'pi bilan 2 ta mahsulot olish (Multi-store xilma-xilligi uchun)
    const currentCount = storeCounts[storeName] || 0;
    if (currentCount >= 2 && cleanProducts.length >= 4) {
      continue;
    }

    // 4. Rasm manbasini olish: pagemap cse_image, serpapi thumbnail yoki fallback
    let thumbnail = item.thumbnail || item.serpapi_thumbnail || '';
    if (!thumbnail && item.pagemap?.cse_image && Array.isArray(item.pagemap.cse_image) && item.pagemap.cse_image[0]?.src) {
      thumbnail = item.pagemap.cse_image[0].src;
    }
    if (!thumbnail || thumbnail.length < 5) {
      thumbnail = getProductFallbackImage(expectedCategory, title);
    }

    // 5. Narxni ajratish - Hech qanday "Bozor narxida" so'zi bo'lmasin!
    let price = item.price;
    if (!price || price === 'Bozor narxida') {
      if (item.snippet) {
        price = extractPriceFromSnippet(item.snippet);
      }
    }
    if (!price || price === 'Bozor narxida') {
      price = 'Narxni do‘kondan tekshiring';
    }

    // Xususiyatlar
    const keySpecs = extractKeySpecs(title, item.snippet, expectedCategory);

    seenTitles.add(titleLower);
    storeCounts[storeName] = currentCount + 1;

    cleanProducts.push({
      id: generateUniqueId(),
      title,
      price,
      source: storeName,
      link: link || '#',
      thumbnail,
      images: [thumbnail],
      snippet: item.snippet,
      region: targetRegion || 'Toshkent',
      keySpecs,
    });

    if (cleanProducts.length >= 8) break; // Eng mos 8 ta variant
  }

  return cleanProducts;
}

/**
 * 🌐 Backend logic for Multi-Store Scraping and Validation (v6.0)
 */
export async function fetchAndEnrichStores(
  expandedQuery: string,
  category?: string,
  region?: string,
  originalSearchTerm?: string
): Promise<SerpProductItem[]> {
  const apiKey = getSerpApiKey();
  if (!apiKey) {
    console.warn('[SerpAPI] SERPAPI_API_KEY mavjud emas');
    return [];
  }

  const rawResults: any[] = [];
  const cleanQuery = expandedQuery.trim();

  try {
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google');
    url.searchParams.set('q', cleanQuery);
    url.searchParams.set('gl', 'uz');
    url.searchParams.set('hl', 'uz');
    url.searchParams.set('num', '20'); // Ko'proq natija tortib olish
    url.searchParams.set('api_key', apiKey);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 9000);

    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { 'Accept': 'application/json' },
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const shopping = data.inline_shopping_results || data.shopping_results || [];
      const organic = data.organic_results || [];
      rawResults.push(...shopping, ...organic);
    }
  } catch (err: any) {
    console.warn('[SerpAPI fetchAndEnrichStores error]:', err?.message || err);
  }

  const categoryKey = detectCategoryKey(originalSearchTerm || cleanQuery, category);
  // 🛡️ The Absolute Gatekeeper: Agregator API ma'lumotlarini qat'iy sanitizatsiya qilish
  const sanitized = sanitizeAggregatedResults(rawResults, categoryKey, region || 'Toshkent');
  const strictlyValid = sanitized.filter(item => isStrictValidProduct(item, categoryKey));

  // Agar 10 tadan kam bo'lsa, ruxsat etilgan do'konlardan (Uzum, Yandex, Wildberries, Olcha, Texnomart) qo'shimcha mos natijalarni ham qo'shamiz
  if (strictlyValid.length < 10 && rawResults.length > 0) {
    const seen = new Set(strictlyValid.map(i => i.title.toLowerCase()));
    for (const item of rawResults) {
      if (strictlyValid.length >= 12) break;
      const title = (item.title || '').trim();
      const link = (item.link || item.product_link || '').trim();
      if (!title || !link || seen.has(title.toLowerCase())) continue;
      if (BLOG_AND_ARTICLE_KEYWORDS.some(kw => title.toLowerCase().includes(kw))) continue;
      if (STOP_WORDS.some(sw => title.toLowerCase().includes(sw) || link.toLowerCase().includes(sw))) continue;

      let matchedStore: { name: string; badge: string; domain: string } | null = null;
      for (const [domain, meta] of Object.entries(ALLOWED_ECOMMERCE_STORES)) {
        if (link.toLowerCase().includes(domain) || (item.source || '').toLowerCase().includes(meta.name.toLowerCase())) {
          matchedStore = meta;
          break;
        }
      }
      if (!matchedStore) continue;

      const parsedPrice = parseUzbekPrice(item.price || item.snippet);
      const img = item.thumbnail || item.serpapi_thumbnail || item.pagemap?.cse_image?.[0]?.src || '';
      seen.add(title.toLowerCase());
      strictlyValid.push({
        id: generateUniqueId(),
        title: title.slice(0, 95),
        price: parsedPrice ? `${parsedPrice.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m` : 'Do‘kondan ko‘ring',
        priceNumber: parsedPrice || 0,
        source: matchedStore.name,
        storeBadge: matchedStore.badge,
        link,
        directUrl: link,
        thumbnail: img,
        images: img ? [img] : [],
        snippet: (item.snippet || `${matchedStore.name} do‘konidagi taklif`).slice(0, 120),
        region: region || 'Toshkent',
        keySpecs: extractKeySpecs(title, item.snippet, categoryKey),
      });
    }
  }
  return strictlyValid;
}

/**
 * Qidiruv yordamchisi (Directive v7.0 Mosligi bilan)
 */

/**
 * ⚡ IQTISODCHI REAL-TIME SEARCH ENGINE (v19.0)
 * O'zbekistonning barcha rasmiy do'konlari narxlari va yuqori sifatli HD rasmlarini
 * o'ta tez (keshlash va sub-sekund agregatsiya bilan) tortib olish dvigateli.
 */
const searchMemoryCache = new Map<string, { data: SerpProductItem[]; expiresAt: number }>();

export async function searchMaxProfit(
  query: string,
  category?: string,
  region?: string
): Promise<SerpProductItem[]> {
  const cleanTerm = stripRegionFromQuery(query).trim();
  if (!cleanTerm) return [];

  const targetRegion = region || 'Toshkent';
  const cacheKey = `${cleanTerm.toLowerCase()}__${targetRegion.toLowerCase()}`;

  // ⚡ 1-QADAM: Xotiradagi o'ta tez kesh (0-1ms javob tezligi!)
  const cached = searchMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const catKey = detectCategoryKey(cleanTerm, category);
  const rule = CATEGORY_RULES[catKey] || CATEGORY_RULES['boshqa'] || { monthly_kwh_est: 0, min_price: 10000, max_price: 100000000, regional_insight: {} };
  const energy = calculateEnergyMetrics(catKey);
  const regInsight = (rule.regional_insight && rule.regional_insight[targetRegion]) || (rule.regional_insight && rule.regional_insight['default']) || "Rasmiy kafolat va yetkazib berish xizmati bilan.";

  // URL 1: Search endpoint
  const searchUrl = `https://maxprofit.uz/search?q=${encodeURIComponent(cleanTerm)}`;
  
  // URL 2: Kategoriya sahifalari
  const categoryMap: Record<string, string> = {
    'konditsioner': '/katalog/konditsionerlar',
    'noutbuk': '/katalog/noutbuklar',
    'televizor': '/katalog/televizorlar',
    'muzlatgich': '/katalog/muzlatgichlar',
    'kir_yuvish': '/katalog/kir-yuvish-mashinalari',
    'elektr_choynak': '/katalog/choynaklar',
  };

  const urlsToTry = [searchUrl];
  if (categoryMap[catKey]) {
    urlsToTry.push(`https://maxprofit.uz${categoryMap[catKey]}`);
  }

  for (const url of urlsToTry) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5500);

      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'uz,ru;q=0.9',
          'Cache-Control': 'no-cache',
        },
      });
      clearTimeout(timeoutId);

      if (!res.ok) continue;

      const html = await res.text();
      const results: SerpProductItem[] = [];
      const seenTitles = new Set<string>();

      // A. Natijalar sonini aniqlash (Results count)
      const headM = html.match(/Результатов:\s*<span>(\d+)<\/span>/i);
      const totalResultsCount = headM ? parseInt(headM[1], 10) : 0;

      // B. Eng arzon narx banneri (Best Banner with Crown)
      let bestBanner: BestBannerData | null = null;
      const bbM = html.match(/<div class="best-banner"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/);
      if (bbM) {
        const bbHtml = bbM[0];
        const bImg = bbHtml.match(/<img[^>]+src=["']([^"']+)["']/);
        const bTitle = bbHtml.match(/<div class="n">([^<]+)<\/div>/);
        const bStore = bbHtml.match(/<div class="best-store">([\s\S]*?)<\/div>/);
        const bPrice = bbHtml.match(/<div class="p">([\s\S]*?)<\/div>/);
        const bLink = bbHtml.match(/href=["']([^"']+)["']/);

        let cleanLink = bLink ? bLink[1].replace(/&amp;/g, '&') : '';
        if (cleanLink.startsWith('/')) cleanLink = 'https://maxprofit.uz' + cleanLink;

        bestBanner = {
          title: bTitle ? bTitle[1].trim() : '',
          image: bImg ? (bImg[1].startsWith('//') ? 'https:' + bImg[1] : bImg[1].startsWith('/') ? 'https://maxprofit.uz' + bImg[1] : bImg[1]) : '',
          store: bStore ? bStore[1].replace(/<[^>]+>/g, '').trim() : '',
          price: bPrice ? bPrice[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '',
          link: cleanLink
        };
      }

      // C. Narxlar dinamikasi va tahlili (Price Insight & History)
      let priceInsight: PriceInsightData | null = null;
      const piM = html.match(/<section class="pinsight"[^>]*>([\s\S]*?)<\/section>/);
      if (piM) {
        const pi = piM[1];
        const levelM = pi.match(/<span class="pi-level([^"]*)">([^<]+)<\/span>/);
        const subM = pi.match(/<span class="pi-sub">([^<]+)<\/span>/);
        const chartM = pi.match(/data-pts=(['"])(.*?)\1/);
        let chartPts: Array<[string, string, number, number]> = [];
        if (chartM) {
          try {
            chartPts = JSON.parse(chartM[2].replace(/&quot;/g, '"'));
          } catch {}
        }
        const facts: Array<{ label: string; value: string; sub?: string }> = [];
        const factMatches = pi.match(/<div class="pf">([\s\S]*?)<\/div>/g) || [];
        for (const f of factMatches) {
          const lM = f.match(/<span>([^<]+)<\/span>/);
          const vM = f.match(/<b>([\s\S]*?)<\/b>/);
          const smM = f.match(/<small>([^<]+)<\/small>/);
          facts.push({
            label: lM ? lM[1].trim() : '',
            value: vM ? vM[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '',
            sub: smM ? smM[1].trim() : ''
          });
        }
        const noteM = pi.match(/<p class="pi-note">([\s\S]*?)<\/p>/);
        priceInsight = {
          level: levelM ? levelM[2].trim() : '📈 Narxlar solishtirildi',
          sub: subM ? subM[1].trim() : '· 30 kunlik',
          chart_points: chartPts,
          facts,
          note: noteM ? noteM[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : ''
        };
      }

      // 1. Qidiruv natijalarini parslash (<article class="rrow" ...>)
      const articles = html.match(/<article class="rrow"[\s\S]*?<\/article>/g) || [];
      for (const art of articles) {
        // Rasm
        const imgM = art.match(/<img[^>]+src=['"]([^'"]+)['"]/);
        let img = imgM ? imgM[1] : '';
        if (img.startsWith('//')) img = 'https:' + img;
        else if (img.startsWith('/')) img = 'https://maxprofit.uz' + img;

        // Mahsulot nomi
        const titleM = art.match(/<h3 class="rname">([^<]+)<\/h3>/);
        const title = titleM ? titleM[1].replace(/&quot;/g, '"').trim() : '';
        if (!title || seenTitles.has(title.toLowerCase())) continue;

        // Do'kon
        const storeM = art.match(/<span class="badge-store"[^>]*>([\s\S]*?)<\/span>/);
        let store = storeM ? storeM[1].replace(/<[^>]+>/g, '').trim() : 'Rasmiy do‘kon';
        if (!store) store = 'Rasmiy do‘kon';

        // Do'kon logotipi
        const slogoM = art.match(/<img class="slogo"[^>]+src=['"]([^'"]+)['"]/);
        let storeLogo = slogoM ? slogoM[1] : '';
        if (storeLogo.startsWith('/')) storeLogo = 'https://maxprofit.uz' + storeLogo;

        // Narx
        const priceM = art.match(/data-price="(\d+)"/);
        const priceNum = priceM ? parseInt(priceM[1], 10) : 0;
        if (!priceNum || priceNum < 1000) continue;

        // Eski narx
        const oldM = art.match(/<span class="old">([^<]+)<\/span>/);
        const oldPriceStr = oldM ? oldM[1].replace(/\s+/g, ' ').trim() : '';

        // Chegirma
        const discM = art.match(/data-discount="(\d+)"/);
        const discount = discM ? parseInt(discM[1], 10) : 0;

        // Havola (Direct merchant link yoki MaxProfit redirect)
        const urlM = art.match(/data-url="([^'"]+)"/);
        let directUrl = urlM ? urlM[1] : '';
        const goM = art.match(/href=['"](\/go\?u=[^'"]+)['"]/);
        let link = directUrl || (goM ? 'https://maxprofit.uz' + goM[1].replace(/&amp;/g, '&') : `https://maxprofit.uz/search?q=${encodeURIComponent(title)}`);

        // Muddatli to'lov (Installment)
        const instM = art.match(/<div class="inst">([^<]+(?:<span[^>]*>[^<]+<\/span>)*)<\/div>/);
        const installment = instM ? instM[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';

        // Yetkazib berish (Delivery)
        const delivM = art.match(/<span>🚚\s*([^<]+)<\/span>/);
        const delivery = delivM ? delivM[1].trim() : '';

        // Do'kon ma'lumotlarini aniqlash
        let storeDisplayName = store;
        let storeBadge = discount > 0 ? `-${discount}% Chegirma` : 'Narx taqqoslandi';
        for (const [dom, meta] of Object.entries(ALLOWED_ECOMMERCE_STORES)) {
          if (store.toLowerCase().includes(dom.replace(/\.uz|\.com/g, '')) || store.toLowerCase().includes(meta.name.toLowerCase())) {
            storeDisplayName = meta.name;
            if (discount <= 0) storeBadge = meta.badge;
            break;
          }
        }

        seenTitles.add(title.toLowerCase());

        results.push({
          id: generateUniqueId(),
          title: title.slice(0, 95),
          price: `${priceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`,
          priceNumber: priceNum,
          oldPrice: oldPriceStr ? `${oldPriceStr} so‘m` : undefined,
          oldPriceNumber: oldPriceStr ? parseInt(oldPriceStr.replace(/\D/g, ''), 10) : undefined,
          discount: discount > 0 ? discount : undefined,
          source: storeDisplayName,
          storeBadge: storeBadge,
          storeLogo,
          link,
          directUrl: directUrl || link,
          thumbnail: img,
          images: [img],
          snippet: `${storeDisplayName} do‘konida mavjud.${delivery ? ` ${delivery}.` : ''}`,
          region: targetRegion,
          keySpecs: extractKeySpecs(title, '', catKey),
          deliveryInfo: delivery || undefined,
          installment: installment || undefined,
          monthlyKwh: energy.monthlyKwh,
          monthlyCostUzs: energy.monthlyCostUzs,
          roiVerdict: regInsight,
          badges: discount > 0 ? [`-${discount}% Chegirma`, 'Eng sara narx'] : ['Eng sara narx'],
          isBestPrice: results.length === 0,
        });
      }

      // 2. Kategoriya sahifalari (<a class="pcard" ...>) agar rrow bo'sh bo'lsa
      if (results.length === 0) {
        const pcards = html.match(/<a class="pcard"[\s\S]*?<\/a>/g) || [];
        for (const pc of pcards) {
          const imgM = pc.match(/<img[^>]+src=['"]([^'"]+)['"]/);
          let img = imgM ? imgM[1] : '';
          if (img.startsWith('//')) img = 'https:' + img;
          else if (img.startsWith('/')) img = 'https://maxprofit.uz' + img;

          const titleM = pc.match(/<div class="pc-title">([^<]+)<\/div>/);
          const title = titleM ? titleM[1].trim() : '';
          if (!title || seenTitles.has(title.toLowerCase())) continue;

          const priceM = pc.match(/<span class="pc-n">([\d\s\u00a0]+)<\/span>/) || pc.match(/<div class="pc-price">\s*([\d\s\u00a0]+)/);
          const priceDigits = priceM ? priceM[1].replace(/[^\d]/g, '') : '';
          const priceNum = priceDigits ? parseInt(priceDigits, 10) : 0;
          if (!priceNum) continue;

          const linkM = pc.match(/href="([^"]+)"/);
          const slug = linkM ? linkM[1] : '';

          seenTitles.add(title.toLowerCase());

          results.push({
            id: generateUniqueId(),
            title: title.slice(0, 95),
            price: `${priceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`,
            priceNumber: priceNum,
            source: 'MaxProfit',
            storeBadge: 'Eng yaxshi narx',
            link: slug ? `https://maxprofit.uz${slug}` : `https://maxprofit.uz/search?q=${encodeURIComponent(title)}`,
            directUrl: slug ? `https://maxprofit.uz${slug}` : undefined,
            thumbnail: img,
            images: [img],
            snippet: `Bir nechta do‘konlar narxlari taqqoslandi.`,
            region: targetRegion,
            keySpecs: extractKeySpecs(title, '', catKey),
            monthlyKwh: energy.monthlyKwh,
            monthlyCostUzs: energy.monthlyCostUzs,
            roiVerdict: regInsight,
            badges: ['Eng sara narx', 'Do‘konlar taqqoslandi'],
          });
        }
      }

      if (results.length > 0) {
        results.sort((a, b) => (a.priceNumber || 0) - (b.priceNumber || 0));
        const finalResults = results.slice(0, 24);
        (finalResults as any).priceInsight = priceInsight;
        (finalResults as any).bestBanner = bestBanner;
        (finalResults as any).totalResultsCount = totalResultsCount || results.length;

        // ⚡ Keshga yozish (15 daqiqa saqlanadi - keyingi so'rovlar 0-1ms!)
        searchMemoryCache.set(cacheKey, {
          data: finalResults,
          expiresAt: Date.now() + 15 * 60 * 1000
        });

        return finalResults;
      }
    } catch (err) {
      console.warn('[Arzon oling search error]:', err);
    }
  }

  return [];
}

function normalizeUzText(s: string): string {
  return (s || '')
    .replace(/&lsquo;|&rsquo;|&#039;|&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/['‘’ʻ`]/g, "'")
    .toLowerCase()
    .trim();
}

function stemUzToken(tok: string): string {
  if (tok.length > 4 && tok.endsWith('lari')) return tok.slice(0, -4);
  if (tok.length > 4 && tok.endsWith('lar')) return tok.slice(0, -3);
  if (tok.length > 4 && (tok.endsWith('si') || tok.endsWith('ni') || tok.endsWith('ga') || tok.endsWith('da'))) return tok.slice(0, -2);
  if (tok.length > 4 && tok.endsWith('i')) return tok.slice(0, -1);
  return tok;
}

const QUERY_BRANDS = /^(samsung|artel|lg|shivaki|hofmann|hisense|haier|midea|gree|beko|bosch|indesit|electrolux|philips|tefal|xiaomi|premier|avalon|ziffler|goodwell|immer|royal|ferre|vesta|tcl|sony|braun|dyson|polaris|kitfort|vitek|redmond|ariston|gorenje|gefest|roison|moonx)$/;

/**
 * 🔍 Sarlavha qidiruv so'ziga mosligini tekshirish (o'zbekcha apostrof, qo'shimcha va aksessuarlarni aqlli tahlil)
 */
function isRelevantDirectMatch(title: string, query: string, catKey: string): boolean {
  // Maishiy texnika so'ralganda: sarlavha aynan shu texnika bo'lishi shart (u uchun kimyo/ehtiyot qism emas),
  // brend va model so'zlari esa sarlavhada bo'lishi kerak. Til (o'zbek/rus) va so'z shakli ahamiyatsiz.
  const wanted = parseQueryType(query);
  if (wanted.type?.household) {
    const found = classifyTitle(title);
    if (found.kind === 'accessory') return false;
    if (found.type) {
      if (!typeAccepts(wanted.type.key, found.type.key)) return false;
      const lt = latin(title);
      const flat = lt.replace(/[^a-z0-9]/g, '');
      return wanted.rest.every((w, i) => {
        const next = wanted.rest[i + 1] || '';
        const isSize = /^\d+(\.\d+)?$/.test(w) && /^(kg|l|litr|dyuym|duym|gb|sm|vt|kvt|btu|m2|kv)/.test(next);
        const isCode = /\d/.test(w) && !isSize && !/^\d+(kg|l|litr|gb|sm|vt|btu)$/.test(w);
        const brand = filterBrand(w);
        const isBrand = QUERY_BRANDS.test(w) || brand !== OTHER_BRAND;
        return (!isCode && !isBrand) || flat.includes(w.replace(/[^a-z0-9]/g, '')) || (brand !== OTHER_BRAND && filterBrand(title) === brand);
      });
    }
  }
  const t = normalizeUzText(title);
  const q = normalizeUzText(query);
  const rawTokens = q.split(/\s+/).filter(w => w.length >= 2);
  if (rawTokens.length === 0) return true;

  // Umumiy sifat/aniqlovchi so'zlarni majburiy ro'yxatdan chiqarish (asosiy tovar so'zi qolsa)
  const optionalModifiers = new Set(["qo'l", "erkaklar", "ayollar", "bolalar", "qishki", "yozgi", "uchun", "arzon", "yangi", "original", "sifatli"]);
  const coreTokens = rawTokens.filter(w => !optionalModifiers.has(w));
  const checkTokens = (coreTokens.length > 0 ? coreTokens : rawTokens).map(stemUzToken);

  const hasMatch = checkTokens.every(tok => t.includes(tok));
  if (!hasMatch) return false;

  // Soat qidirganda akkumulyator (A/soat) yoki blender/kesgichlarni chiqarmaslik
  if (checkTokens.some(tok => tok === 'soat' || tok === 'watch')) {
    if (/\b(a\/soat|akkumulyator|blender|kesgich|plitka)\b/i.test(t)) return false;
  }

  // Telefon / Noutbuk / Televizor qidirganda chexol/oyna/pultlarni chiqarmaslik
  const isDeviceCat = catKey === 'telefon' || catKey === 'noutbuk' || catKey === 'televizor';
  const userWantsAccessory = /\b(chexol|g'ilof|oyna|steklo|pult|kabel|zaryadka|sumka|kronshteyn)\b/i.test(q);
  if (isDeviceCat && !userWantsAccessory) {
    if (/\b(chexol|g'ilof|himoya oynasi|steklo|pult|kronshteyn|shisha|plyonka)\b/i.test(t)) {
      return false;
    }
    // Kirill so'zlarida \b ishlamaydi — chegarani qo'lda tekshiramiz
    if (/(^|[^а-яё])(кабель|чехол|стекло|пл[её]нка|кронштейн|пульт|розетк[аи]|приставк[аи]|креплени[ея]|подставк[аи]|адаптер|антенн[аы]|запчаст[ьи]|ремонт)([^а-яё]|$)/i.test(t)) {
      return false;
    }
  }
  return true;
}

/**
 * ⚡ Olcha.uz Tezkor To'g'ridan-to'g'ri API Qidiruvi (~400ms)
 */
async function searchOlchaDirect(query: string, catKey: string, targetRegion: string): Promise<SerpProductItem[]> {
  try {
    // Olcha API ko'p so'zli so'rovda ko'pincha 0 qaytaradi (2026-12 tekshirilgan): avval to'liq so'rov,
    // so'ng eng uzun 2 ta so'z alohida. Moslik baribir isRelevantDirectMatch bilan butun so'rov bo'yicha tekshiriladi.
    const olchaFetch = async (q: string): Promise<any[]> => {
      const controller = new AbortController();
      const tid = setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch(`https://api.olcha.uz/api/v2/products?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' },
        });
        if (!res.ok) throw new Error(`olcha HTTP ${res.status}`);
        const data = await res.json();
        return data?.data?.products || [];
      } finally {
        clearTimeout(tid);
      }
    };
    let rawList: any[] = await olchaFetch(query);
    if (rawList.length === 0) {
      const words = Array.from(new Set(normalizeUzText(query).split(/\s+/).filter((w) => w.length >= 3)))
        .sort((a, b) => b.length - a.length)
        .slice(0, 2);
      if (words.length > 1) {
        const lists = await Promise.all(words.map((w) => olchaFetch(w).catch(() => [] as any[])));
        const seenIds = new Set<string>();
        rawList = lists.flat().filter((p: any) => {
          const k = String(p.id ?? p.slug ?? p.name_oz);
          if (seenIds.has(k)) return false;
          seenIds.add(k);
          return true;
        });
      }
    }
    const results: SerpProductItem[] = [];

    for (const p of rawList.slice(0, 40)) {
      const title = (p.name_oz || p.name_uz || p.name_ru || p.name || '').trim();
      const priceNum = parseInt(String(p.total_price || p.price || '0').replace(/\D/g, ''), 10);
      if (!title || !priceNum || priceNum < 1000) continue;
      if (!isRelevantDirectMatch(title, query, catKey)) continue;

      const oldPriceNum = parseInt(String(p.old_price || '0').replace(/\D/g, ''), 10);
      const img = p.main_image || p.image || '';
      if (!img) continue;

      const productUrl = p.alias
        ? `https://olcha.uz/oz/product/view/${encodeURIComponent(p.alias)}`
        : `https://olcha.uz/oz/search?q=${encodeURIComponent(title)}`;
      const warrantyMonths = Number(p.warranty_month) || 0;

      results.push({
        id: generateUniqueId(),
        title: title.slice(0, 95),
        price: `${priceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`,
        priceNumber: priceNum,
        oldPrice: oldPriceNum > priceNum ? `${oldPriceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m` : undefined,
        oldPriceNumber: oldPriceNum > priceNum ? oldPriceNum : undefined,
        discount: oldPriceNum > priceNum ? Math.round(((oldPriceNum - priceNum) / oldPriceNum) * 100) : undefined,
        source: 'Olcha',
        storeBadge: 'Olcha',
        link: productUrl,
        directUrl: productUrl,
        thumbnail: img,
        images: [img],
        snippet: `Olcha do‘konida mavjud.`,
        region: targetRegion,
        keySpecs: extractKeySpecs(title, '', catKey),
        ...(warrantyMonths > 0 ? { warranty: `${warrantyMonths} oy kafolat (Olcha ma’lumoti)` } : {}),
        badges: [],
      });
    }
    return results;
  } catch (e) {
    throw e; // circuit breaker hisoblashi uchun
  }
}

export function parseAsaxiyHtml(html: string, query: string, catKey: string, targetRegion: string): SerpProductItem[] {
  // Kartochka chegarasi — "product__item" klassi (yonidagi bezak klasslari vaqti-vaqti bilan o'zgaradi)
  const cards = html.split(/class="(?:[^"]*\s)?product__item(?:\s[^"]*)?"/).slice(1, 25);
  let readable = 0;
  const results: SerpProductItem[] = [];

  for (const c of cards) {
    // Kartochka oxiridagi yashirin savat ma'lumoti eng barqaror manba; bo'lmasa ko'rinadigan teglar o'qiladi
    const attr = (n: string) => c.match(new RegExp(`\\s${n}="([^"]*)"`))?.[1] || '';
    const titleM = c.match(/product__item__info-title[^>]*>([\s\S]*?)<\/span>/);
    const rawTitle = (attr('data-name') || (titleM ? titleM[1].replace(/<[^>]+>/g, '') : '')).replace(/\s+/g, ' ').trim();
    const title = rawTitle.replace(/&lsquo;|&rsquo;|&#039;/gi, '‘').replace(/&quot;/gi, '"').replace(/&amp;/gi, '&');
    if (!title) continue;
    const priceM = c.match(/product__item-price[^>]*>([\s\S]*?)<\/span>/);
    const priceStr = attr('data-price') || attr('data-actual-price') || (priceM ? priceM[1].replace(/<[^>]+>/g, '').trim() : '');
    const priceNum = parseInt(priceStr.replace(/\D/g, ''), 10);
    if (!priceNum || priceNum < 1000) continue;
    readable++;
    if (!isRelevantDirectMatch(title, query, catKey)) continue;

    // Mahsulot rasmi nomzodlari (CDN yangi tovarlarda 404 berishi mumkin — brauzer navbat bilan sinaydi)
    const imgCandidates = Array.from(
      new Set(
        [
          ...Array.from(c.matchAll(/(?:data-src|data-fallback|src)="(https?:\/\/(?:cdn|assets)\.asaxiy\.uz\/[^"]+\.(?:jpe?g|png|webp)[^"]*)"/g)).map((m) => m[1]),
          attr('data-img'),
        ].filter((u): u is string => Boolean(u) && !/\.svg(\?|$)/i.test(u as string))
      )
    ).slice(0, 4);
    const img = imgCandidates[0] || '';

    const hrefM = c.match(/href="([^"]*\/product\/[^"]+)"/);
    const productUrl = hrefM
      ? (hrefM[1].startsWith('http') ? hrefM[1] : `https://asaxiy.uz${hrefM[1]}`)
      : `https://asaxiy.uz/product?key=${encodeURIComponent(title)}`;

    results.push({
      id: generateUniqueId(),
      title: title.slice(0, 95),
      price: `${priceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`,
      priceNumber: priceNum,
      source: 'Asaxiy',
      storeBadge: 'Yetkazib berish',
      link: productUrl,
      directUrl: productUrl,
      thumbnail: img,
      images: imgCandidates,
      snippet: `Asaxiy internet do‘konida mavjud.`,
      region: targetRegion,
      keySpecs: extractKeySpecs(title, '', catKey),
      badges: [],
    });
  }
  // Sahifada mahsulot bor, lekin birortasi ham o'qilmadi: sayt tuzilishi o'zgargan — "topilmadi" emas, xato
  if (readable === 0 && html.includes('product__item')) throw new Error('asaxiy: sahifa tuzilishi o‘zgargan, kartochkalar o‘qilmadi');
  return results;
}

/**
 * ⚡ Asaxiy.uz Tezkor To'g'ridan-to'g'ri Qidiruvi (~900ms)
 */
async function searchAsaxiyDirect(query: string, catKey: string, targetRegion: string): Promise<SerpProductItem[]> {
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 3200);
    const url = `https://asaxiy.uz/product?key=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36' },
    });
    clearTimeout(tid);
    if (!res.ok) throw new Error(`asaxiy HTTP ${res.status}`);

    const html = await res.text();
    return parseAsaxiyHtml(html, query, catKey, targetRegion);
  } catch (e) {
    throw e; // circuit breaker hisoblashi uchun
  }
}

/* ------------------------------------------------------------------ */
/* Rus tilidagi kataloglar (Glotr, Alif Shop) uchun so'rovni moslash    */
/* ------------------------------------------------------------------ */
const UZ_RU_PRODUCT_WORDS: Array<[RegExp, string]> = [
  [/\bkir yuvish mashina(si|lari)?\b/g, 'стиральная машина'],
  [/\bidish yuvish mashina(si|lari)?\b/g, 'посудомоечная машина'],
  [/\bkir quritish mashina(si|lari)?\b/g, 'сушильная машина'],
  [/\btikuv mashina(si|lari)?\b/g, 'швейная машина'],
  [/\brobot changyutkich(lar)?\b/g, 'робот пылесос'],
  [/\bchangyutkich(lar)?\b/g, 'пылесос'],
  [/\bsmartfon(lar)?\b/g, 'смартфон'],
  [/\btelefon(lar)?\b/g, 'телефон'],
  [/\bnoutbuk(lar)?\b/g, 'ноутбук'],
  [/\bplanshet(lar)?\b/g, 'планшет'],
  [/\btelevizor(lar)?\b/g, 'телевизор'],
  [/\bmuzlatgich(lar)?\b/g, 'холодильник'],
  [/\bkonditsioner(lar)?\b/g, 'кондиционер'],
  [/\bgaz plita(si|lar)?\b/g, 'газовая плита'],
  [/\belektr plita(si|lar)?\b/g, 'электрическая плита'],
  [/\bduxovka(lar)?\b/g, 'духовой шкаф'],
  [/\bmikroto.?lqinli pech(lar)?\b/g, 'микроволновая печь'],
  [/\bsuv isitgich(lar)?\b/g, 'водонагреватель'],
  [/\bisitgich(lar)?\b/g, 'обогреватель'],
  [/\bventilyator(lar)?\b/g, 'вентилятор'],
  [/\belektr choynak(lar)?\b/g, 'электрочайник'],
  [/\bchoynak(lar)?\b/g, 'чайник'],
  [/\bmultivarka(lar)?\b/g, 'мультиварка'],
  [/\bdazmol(lar)?\b/g, 'утюг'],
  [/\bquloqchin(lar)?\b/g, 'наушники'],
  [/\bsmart soat(lar)?\b/g, 'смарт часы'],
  [/\bmonitor(lar)?\b/g, 'монитор'],
  [/\bprinter(lar)?\b/g, 'принтер'],
  [/\baerogril(lar)?\b/g, 'аэрогриль'],
  [/\bblender(lar)?\b/g, 'блендер'],
];

/** O'zbekcha tovar so'zlarini ruschaga o'giradi (brend va model lotinda qoladi). O'zgarmasa null. */
export function toRussianQuery(query: string): string | null {
  const parsed = parseQueryType(query);
  if (parsed.type) {
    if (/[а-яё]/i.test(query)) return null;
    return [parsed.type.ru, ...parsed.rest].join(' ');
  }
  const q = normalizeUzText(query);
  let out = q;
  for (const [re, ru] of UZ_RU_PRODUCT_WORDS) out = out.replace(re, ru);
  return out !== q ? out.trim() : null;
}

function relevantInAnyLanguage(title: string, query: string, catKey: string): boolean {
  if (isRelevantDirectMatch(title, query, catKey)) return true;
  const ru = toRussianQuery(query);
  return ru ? isRelevantDirectMatch(title, ru, catKey) : false;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&#0?39;|&lsquo;|&rsquo;/gi, '’')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&laquo;|&raquo;/gi, '"');
}

async function fetchStoreHtml(url: string, timeoutMs: number): Promise<string> {
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ru,uz;q=0.8',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(tid);
  }
}

/** Glotr.uz qidiruv sahifasi HTML'idan mahsulotlarni ajratadi (testlanadigan sof funksiya) */
export function parseGlotrHtml(html: string, query: string, catKey: string, targetRegion: string): SerpProductItem[] {
  const out: SerpProductItem[] = [];
  const cards = html.split('product-card__parent').slice(1, 41);
  for (const c of cards) {
    const linkTag = c.match(/<a\b[^>]*product-card__link[^>]*>([\s\S]*?)<\/a>/);
    if (!linkTag) continue;
    // Glotr atributlarni bittalik qo'shtirnoqda yozadi — ikkala uslub ham qabul qilinadi
    const href = linkTag[0].match(/href=['"]([^'"]+)['"]/)?.[1] || '';
    const title = decodeEntities(linkTag[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!href || !title || !/-p-\d+\/?$/.test(href)) continue;
    if (!relevantInAnyLanguage(title, query, catKey)) continue;

    const priceBlock = c.match(/price-retail[^>]*>([\s\S]*?)<\/div>/)?.[1] || '';
    const priceNum = parseInt(priceBlock.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[^\d]/g, ''), 10);
    if (!priceNum || priceNum < 10000) continue;

    const imgTag = c.match(/<img\b[^>]*lazyload-img[^>]*>/)?.[0] || '';
    const img = (imgTag.match(/data-src=['"](https:\/\/[^'"]+)['"]/)?.[1] || '').replace(/&amp;/g, '&');
    const url = href.startsWith('http') ? href : `https://glotr.uz${href}`;
    out.push({
      id: generateUniqueId(),
      title: title.slice(0, 110),
      price: `${priceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`,
      priceNumber: priceNum,
      source: 'Glotr',
      storeBadge: /text-stock text-success/.test(c) ? 'Mavjud' : 'Sotuvchilar bozori',
      link: url,
      directUrl: url,
      thumbnail: img,
      images: img ? [img] : [],
      snippet: 'Glotr.uz bozorida sotuvchi taklifi.',
      region: targetRegion,
      keySpecs: extractKeySpecs(title, '', catKey),
      badges: [],
    } as SerpProductItem);
  }
  return out;
}

async function searchGlotrDirect(query: string, catKey: string, targetRegion: string): Promise<SerpProductItem[]> {
  const term = toRussianQuery(query) || query;
  const html = await fetchStoreHtml(`https://glotr.uz/search/?term=${encodeURIComponent(term)}`, 5000);
  return parseGlotrHtml(html, query, catKey, targetRegion);
}

/** Nuxt 3 "__NUXT_DATA__" (devalue) massividan qiymatni tiklaydi: sonlar — shu massivdagi indekslar */
function devalueRead(arr: any[], idx: any, depth = 0): any {
  if (typeof idx !== 'number' || idx < 0 || idx >= arr.length || depth > 6) return null;
  const v = arr[idx];
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    if (typeof v[0] === 'string' && v.length === 2 && typeof v[1] === 'number') return devalueRead(arr, v[1], depth + 1); // ["Reactive", i]
    return v.map((i) => devalueRead(arr, i, depth + 1));
  }
  const o: Record<string, any> = {};
  for (const k of Object.keys(v)) o[k] = devalueRead(arr, v[k], depth + 1);
  return o;
}

/** Alif Shop qidiruv sahifasidagi ichki JSON'dan mahsulotlarni ajratadi (testlanadigan sof funksiya) */
export function parseAlifHtml(html: string, query: string, catKey: string, targetRegion: string): SerpProductItem[] {
  const m = html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  let arr: any[];
  try {
    arr = JSON.parse(m[1]);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const holder = arr.find((x) => x && typeof x === 'object' && !Array.isArray(x) && 'items' in x && 'n_items' in x && 'n_pages' in x);
  if (!holder) return [];
  let itemIdx: any = arr[holder.items];
  if (Array.isArray(itemIdx) && typeof itemIdx[0] === 'string' && typeof itemIdx[1] === 'number') itemIdx = arr[itemIdx[1]];
  if (!Array.isArray(itemIdx)) return [];

  const out: SerpProductItem[] = [];
  for (const i of itemIdx.slice(0, 20)) {
    const it = devalueRead(arr, i);
    if (!it || typeof it !== 'object') continue;
    const title = String(it.product?.name || it.name || '').replace(/\s+/g, ' ').trim();
    const slug = String(it.slug || '');
    const tiyin = Number(it.price);
    const priceNum = Number.isFinite(tiyin) ? Math.round(tiyin / 100) : 0;
    if (!title || !slug || priceNum < 10000) continue;
    if (typeof it.quantity === 'number' && it.quantity <= 0) continue;
    if (!relevantInAnyLanguage(title, query, catKey)) continue;
    const oldNum = Number(it.old_price) > tiyin ? Math.round(Number(it.old_price) / 100) : 0;
    const rawImg = String(it.image_path_v2?.webp || it.image_path_v2?.original || '');
    const img = /^https:\/\//.test(rawImg) ? encodeURI(decodeURI(rawImg)) : '';
    const url = `https://alifshop.uz/moderated-offer/${encodeURIComponent(slug)}`;
    out.push({
      id: generateUniqueId(),
      title: title.slice(0, 110),
      price: `${priceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`,
      priceNumber: priceNum,
      ...(oldNum ? { oldPrice: `${oldNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`, oldPriceNumber: oldNum, discount: Math.round((1 - priceNum / oldNum) * 100) } : {}),
      source: 'Alif Shop',
      storeBadge: 'Nasiya savdo',
      link: url,
      directUrl: url,
      thumbnail: img,
      images: img ? [img] : [],
      snippet: 'Alif Shop do‘konida mavjud.',
      region: targetRegion,
      keySpecs: extractKeySpecs(title, '', catKey),
      badges: [],
    } as SerpProductItem);
  }
  return out;
}

async function searchAlifDirect(query: string, catKey: string, targetRegion: string): Promise<SerpProductItem[]> {
  const term = toRussianQuery(query) || query;
  const page = `https://alifshop.uz/search?search_request=${encodeURIComponent(term)}`;
  const type = parseQueryType(query).type;
  // Qidiruv sahifasida faqat 20 ta "ommabop" taklif bor, eng arzoni ular orasida bo'lmasligi mumkin: texnikada arzonidan boshlab ham so'raladi.
  // Quyi narx — ehtiyot qismlar (shlang, tortma) sahifani to'ldirib qo'ymasligi uchun. Do'kon ikkala chegarani ham, tiyinda kutadi
  const pages = [page, ...(type?.household ? [`${page}&price_order=cheap-first&min_price=${type.minPrice * 100}&max_price=${1e12}`] : [])];
  const found = await Promise.all(pages.map((u) => fetchStoreHtml(u, u === page ? 5000 : 2800).then((html) => parseAlifHtml(html, query, catKey, targetRegion)).catch((e) => { if (u === page) throw e; return [] as SerpProductItem[]; })));
  const seen = new Set<string>();
  return found.flat().filter((it) => !seen.has(it.link) && Boolean(seen.add(it.link)));
}

/**
 * 🔎 SearXNG (o'zimizning instans, SEARXNG_URL). Ochiq web natijalaridan faqat narxi aniq ajratilganlari olinadi.
 */
async function searchSearxng(query: string, catKey: string, targetRegion: string): Promise<SerpProductItem[]> {
  const base = (process.env.SEARXNG_URL || '').trim().replace(/\/+$/, '');
  if (!base) return [];
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${base}/search?format=json&language=uz-UZ&q=${encodeURIComponent(`${query} narxi so'm`)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`searxng HTTP ${res.status}`);
    const data = await res.json();
    const out: SerpProductItem[] = [];
    for (const r of (data?.results || []).slice(0, 30)) {
      const priceNum = extractPriceFromText(`${r.title || ''} ${r.content || ''}`);
      if (!priceNum || priceNum < 10000) continue;
      const title = String(r.title || '').trim();
      if (!title || !isRelevantDirectMatch(title, query, catKey)) continue;
      if (BLOG_AND_ARTICLE_KEYWORDS.some((k) => title.toLowerCase().includes(k))) continue;
      const link = String(r.url || '');
      if (!/^https:\/\//.test(link)) continue;
      out.push({
        id: generateUniqueId(),
        title: title.slice(0, 95),
        price: `${priceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`,
        priceNumber: priceNum,
        source: extractDomainName(link),
        link,
        directUrl: link,
        thumbnail: r.thumbnail || r.img_src || getProductFallbackImage(catKey, title),
        snippet: String(r.content || '').slice(0, 140),
        region: targetRegion,
        badges: [],
      });
    }
    return out;
  } finally {
    clearTimeout(tid);
  }
}

interface SearchProvider {
  name: string;
  timeoutMs: number;
  enabled: () => boolean;
  run: (q: string, catKey: string, category: string | undefined, region: string) => Promise<SerpProductItem[]>;
}

/**
 * Provayderlar zanjiri (tartib = ishonch darajasi). Har biri circuit breaker + timeout ichida,
 * biri yiqilsa yoki osilsa qolganlari natija beradi.
 * Eslatma: Wildberries (403) va DuckDuckGo (anomaly/challenge sahifasi) avtomatik so'rovlarni bloklaydi —
 * ularning bot-himoyasini chetlab o'tmaymiz, shuning uchun zanjirda yo'q.
 */
export const SEARCH_PROVIDERS: SearchProvider[] = [
  { name: 'maxprofit', timeoutMs: 6500, enabled: () => true, run: (q, _c, cat, r) => searchMaxProfit(q, cat, r) },
  { name: 'olcha', timeoutMs: 4000, enabled: () => true, run: (q, c, _cat, r) => searchOlchaDirect(q, c, r) },
  { name: 'asaxiy', timeoutMs: 4000, enabled: () => true, run: (q, c, _cat, r) => searchAsaxiyDirect(q, c, r) },
  { name: 'glotr', timeoutMs: 6000, enabled: () => true, run: (q, c, _cat, r) => searchGlotrDirect(q, c, r) },
  { name: 'alif', timeoutMs: 6000, enabled: () => true, run: (q, c, _cat, r) => searchAlifDirect(q, c, r) },
  { name: 'searxng', timeoutMs: 5000, enabled: () => Boolean(process.env.SEARXNG_URL), run: (q, c, _cat, r) => searchSearxng(q, c, r) },
];

async function runProvider(p: SearchProvider, q: string, catKey: string, category: string | undefined, region: string) {
  if (!p.enabled()) return { name: p.name, items: [] as SerpProductItem[], status: 'disabled' as const };
  const started = Date.now();
  const items = await withBreaker(`search:${p.name}`, () =>
    Promise.race([
      p.run(q, catKey, category, region),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`${p.name} timeout ${p.timeoutMs}ms`)), p.timeoutMs)),
    ])
  );
  for (const it of items || []) (it as any).provider = p.name;
  return { name: p.name, items: items || [], status: items ? ('ok' as const) : ('failed' as const), ms: Date.now() - started };
}

/** Faqat ochiq web (SerpAPI) — do'kon domenlari bilan cheklangan so'rov; kiyim va boshqa API'siz toifalar uchun */
export async function searchWebStores(query: string, category?: string, region?: string): Promise<SerpProductItem[]> {
  const clean = stripRegionFromQuery(query.replace(/\(.*?\)/g, '').trim());
  if (!clean) return [];
  const key = `web_v1__${clean.toLowerCase()}__${(region || '').toLowerCase()}`;
  const cached = searchMemoryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.data;
  const domains = ['uzum.uz', 'texnomart.uz', 'mediapark.uz', 'asaxiy.uz', 'olcha.uz', 'alifshop.uz', 'idea.uz', 'market.yandex.uz'];
  const items = await fetchAndEnrichStores(`${clean} (${domains.map((d) => `site:${d}`).join(' OR ')})`, category, region || 'Toshkent', clean);
  for (const it of items) (it as any).provider = 'serpapi';
  searchMemoryCache.set(key, { data: items, expiresAt: Date.now() + 30 * 60 * 1000 });
  return items;
}

/**
 * Qidiruv yordamchisi (Parallel Multi-Store Engine + 15m Memory Cache + SerpAPI Fallback)
 */
export async function searchLocalProducts(
  query: string,
  category?: string,
  region?: string,
  mustExclude: string[] = [],
  opts: { webFallback?: boolean } = {}
): Promise<SerpProductItem[]> {
  const webFallback = opts.webFallback !== false;
  const cleanSearchTerm = stripRegionFromQuery(
    query.replace(/\(.*?\)/g, '').replace(/site:[\w.]+/gi, '').trim()
  );
  if (!cleanSearchTerm) return [];

  const targetRegion = region || 'Toshkent';
  const catKey = detectCategoryKey(cleanSearchTerm, category);
  const fullCacheKey = `local_v3__${webFallback ? 'w' : 'd'}__${cleanSearchTerm.toLowerCase()}__${targetRegion.toLowerCase()}`;

  // ⚡ 0ms Memory Cache
  const cached = searchMemoryCache.get(fullCacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // O'lchov so'zi ("55 dyuym") do'kon sarlavhalarida odatda 55" ko'rinishida yoziladi — so'z olib tashlanadi, son qoladi
  const providerTerm = cleanSearchTerm
    .replace(/(^|\s)(dyuym(li|lik)?|duym(li)?|inch(es)?|дюйм[а-яё]*)(?=\s|$)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || cleanSearchTerm;

  // 1-QADAM: provayderlar zanjiri PARALLEL (har biri breaker + timeout ichida)
  const runs = await Promise.all(
    SEARCH_PROVIDERS.map((p) => runProvider(p, providerTerm, catKey, category, targetRegion))
  );
  const byName = Object.fromEntries(runs.map((r) => [r.name, r.items]));
  console.log('[search]', cleanSearchTerm, runs.map((r) => `${r.name}:${r.status}:${r.items.length}`).join(' '));
  const mpItems = byName.maxprofit || [];

  let combined: SerpProductItem[] = [];
  const seen = new Set<string>();
  const addItems = (list: SerpProductItem[]) => {
    for (const item of list) {
      if (mustExclude.length > 0) {
        const normTitle = normalizeUzText(item.title);
        if (mustExclude.some(bad => normTitle.includes(normalizeUzText(bad)))) {
          continue;
        }
      }
      const k = `${item.title.toLowerCase()}__${item.source.toLowerCase()}`;
      if (!seen.has(k)) {
        seen.add(k);
        combined.push(item);
      }
    }
  };

  for (const r of runs) addItems(r.items);

  // 2-QADAM: Keng qidiruv — natija kam yoki do'konlar xilma-xil bo'lmasa O'zbekistonning boshqa do'konlari ham qidiriladi
  const uniqueStores = new Set(combined.map(i => i.source)).size;
  if (webFallback && (combined.length < 20 || uniqueStores < 5)) {
    const isDish = isDishwareQuery(cleanSearchTerm, category) || catKey === 'chinni_idishlar' || catKey === 'oshxona_anjomlari';
    let expandedQuery = cleanSearchTerm;
    if (!expandedQuery.toLowerCase().includes('.uz') && !expandedQuery.toLowerCase().includes('site:')) {
      let domains: string[] = [];
      if (isDish || catKey === 'oshxona_anjomlari') {
        domains = ['uzum.uz', 'wildberries.uz', 'market.yandex.uz', 'texnomart.uz', 'home24.uz', 'olcha.uz'];
      } else if (catKey === 'apparel' || catKey === 'kurtka') {
        domains = ['uzum.uz', 'wildberries.uz', 'market.yandex.uz', 'terrapro.uz', 'sportmaster.uz', 'extremal-shop.uz'];
      } else if (catKey === 'materials') {
        domains = ['uzum.uz', 'stroycenter.uz', 'dombrabotnik.uz', 'mebel.uz', 'home24.uz', 'karcher.uz'];
      } else if (catKey === 'auto') {
        domains = ['uzum.uz', 'autotuning.uz', 'shina.uz', 'avtoelon.uz'];
      } else {
        domains = ['uzum.uz', 'texnomart.uz', 'mediapark.uz', 'beemarket.uz', 'elmakon.uz', 'idea.uz', 'goodzone.uz', 'alifshop.uz', 'market.yandex.uz', 'ishonch.uz'];
      }
      const sitesPart = domains.join(' OR ');
      expandedQuery = `${cleanSearchTerm} (${sitesPart})`;
    }

    const ruMap: Record<string, string> = {
      "qo'lqop": 'перчатки',
      "paypoq": 'носки',
      "qo'l soati": 'часы',
      "soat": 'часы',
      "kurtka": 'куртка',
      "krossovka": 'кроссовки',
    };
    const normQ = normalizeUzText(cleanSearchTerm);
    const ruAlt = Object.entries(ruMap).find(([k]) => normQ.includes(k))?.[1];

    const [serpProducts, olchaAlt] = await Promise.all([
      fetchAndEnrichStores(expandedQuery, category, targetRegion, cleanSearchTerm),
      ruAlt ? searchOlchaDirect(ruAlt, catKey, targetRegion) : Promise.resolve([]),
    ]);
    for (const it of olchaAlt) (it as any).provider = 'olcha';
    for (const it of serpProducts) (it as any).provider = 'serpapi';
    addItems(olchaAlt);
    addItems(serpProducts);
  }

  if (combined.length > 0) {
    // Do'konlar bo'yicha aralashtirish (Round-Robin): bitta do'kon mahsulotlari ketma-ket tiqilib qolmasligi uchun
    const byStore = new Map<string, SerpProductItem[]>();
    for (const item of combined) {
      const st = item.source || 'Boshqa';
      if (!byStore.has(st)) byStore.set(st, []);
      byStore.get(st)!.push(item);
    }
    for (const list of Array.from(byStore.values())) {
      list.sort((a, b) => (a.priceNumber || 999999999) - (b.priceNumber || 999999999));
    }
    const queues = Array.from(byStore.values()).sort((a, b) => {
      const ta = isTrustedStore(a[0]) ? 0 : 1;
      const tb = isTrustedStore(b[0]) ? 0 : 1;
      if (ta !== tb) return ta - tb;
      return (a[0]?.priceNumber || 999999999) - (b[0]?.priceNumber || 999999999);
    });
    const mixed: SerpProductItem[] = [];
    let round = 0;
    while (mixed.length < 40) {
      let added = false;
      for (const q of queues) {
        if (round < q.length && mixed.length < 40) {
          mixed.push(q[round]);
          added = true;
        }
      }
      if (!added) break;
      round++;
    }
    combined = mixed;

    // Agar MaxProfit metadata bo'lsa saqlab qolish
    if ((mpItems as any).priceInsight) (combined as any).priceInsight = (mpItems as any).priceInsight;
    if ((mpItems as any).bestBanner) (combined as any).bestBanner = (mpItems as any).bestBanner;
    (combined as any).totalResultsCount = (mpItems as any).totalResultsCount || combined.length;

    searchMemoryCache.set(fullCacheKey, {
      data: combined,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
  }

  return combined;
}
