/**
 * Do'kon toifa sahifalaridan takliflar (AI sarfisiz). Bu do'konlarning ochiq qidiruvi yo'q, lekin toifa sahifasida
 * mahsulot nomi, narxi va manzili tuzilgan ko'rinishda (JSON-LD) yozilgan.
 */
import type { SerpProductItem } from './serpapi';

type StoreKey = 'texnomart' | 'idea';
/** Toifa kaliti → do'kondagi toifa sahifalari */
const PAGES: Record<StoreKey, Record<string, string[]>> = {
  texnomart: {
    fridge: ['holodilniki'], freezer: ['morozilniki'], washing: ['stiralnye-mashinki'], dishwasher: ['posudomoechnye-mashiny'], tv: ['televizory'], ac: ['vse-kondicionery-5'],
    heater: ['obogrevateli'], water_heater: ['vodonagrevateli'], boiler: ['vodonagrevateli-navien'], fan: ['ventilyatory'], air_purifier: ['ochistiteli-vozduha', 'uvlazhniteli-vozduha'],
    gas_stove: ['gazovye-plity'], electric_stove: ['varochnye-paneli'], oven: ['duhovki', 'mini-pechi'], hood: ['vytyazhki'], microwave: ['mikrovolnovye-pechi'], vacuum: ['pylesosy'],
    kettle: ['elektrochainiki'], blender: ['blender', 'miksery'], multicooker: ['multivarki'], air_fryer: ['gril'], toaster: ['tostery', 'sendvichnicy'], coffee: ['prigotovlenie-kofe'],
    meat_grinder: ['myasorubki'], hair: ['fen-dlya-volos'],
  },
  idea: {
    fridge: ['24-holodil-niki'], freezer: ['216-morozilniki'], washing: ['131-stiral-nye-mashiny-avtomat'], dishwasher: ['181-posudomoechnye-mashiny'], tv: ['9-televizor'],
    ac: ['15-kondicionery'], heater: ['157-obogrevatel'], water_heater: ['13-vodonagrevateli'], boiler: ['14-gazovyj-kotel'], fan: ['120-ventilyatory'],
    air_purifier: ['211-ochistiteli-vozduha', '16-uvlazhnitel-vozduha'], gas_stove: ['107-kuhonnye-plity'], electric_stove: ['178-varochnye-paneli'], oven: ['179-duhovye-shkafy', '22-mini-pech'],
    hood: ['18-vytyazhki'], microwave: ['21-mikrovolnovaya-pech'], vacuum: ['26-pylesosy'], iron: ['30-utyugi'], kettle: ['45-elektrochajniki'], blender: ['33-blendery', '39-miksery'],
    multicooker: ['40-mul-tivarki'], air_fryer: ['239-aerogrili'], toaster: ['43-tostery'], coffee: ['36-kofemashiny', '35-kofevarki'], meat_grinder: ['41-myasorubki'],
    hair: ['52-feny', '51-trimmery', '98-elektrobritvy'], sewing: ['101-shvejnaya-mashina'], water_dispenser: ['171-kulery'],
  },
};
const NAMES: Record<StoreKey, string> = { texnomart: 'Texnomart', idea: 'Idea' };
/** Bitta toifada ko'pi bilan shuncha sahifa o'qiladi, orasida tanaffus bilan: do'kon saytiga yuklama tushmasin */
const MAX_PAGES = 10;
const PAUSE_MS = 1500;

export interface PageOffer { title: string; price: number; url: string; image: string }

const unescape = (s: string) => { try { return JSON.parse(`"${s}"`) as string; } catch { return s; } };
const clean = (s: string) => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Texnomart: har mahsulot JSON-LD ichida nomi, narxi, rasmi va mavjudligi bilan */
export function readTexnomart(html: string): PageOffer[] {
  const out: PageOffer[] = [];
  for (const m of Array.from(html.matchAll(/"@type":"Product","name":"((?:[^"\\]|\\.)*)"([\s\S]*?)(?="@type":"ListItem"|<\/script>)/g))) {
    const price = Number(m[2].match(/"price":"?(\d+)/)?.[1] || 0);
    const id = m[2].match(/\/product\/detail\/(\d+)/)?.[1];
    if (!price || !id || !/InStock/.test(m[2])) continue;
    out.push({ title: clean(unescape(m[1])), price, url: `https://texnomart.uz/ru/product/detail/${id}/`, image: m[2].match(/"image":"(https:[^"]+)"/)?.[1] || '' });
  }
  return out;
}

/** Idea: nomi va manzili kartochka havolasida, narxi shu kartochkaning oxirida ("391 500 сум х 6 мес" — oylik to'lov, narx emas) */
export function readIdea(html: string): PageOffer[] {
  const out: PageOffer[] = [];
  for (const card of html.replace(/<!-- -->/g, '').split('group/product').slice(1)) {
    const link = card.match(/<a class="[^"]*line-clamp[^"]*" href="(\/product\/\d+-[a-z0-9-]+)">([^<]+)<\/a>/);
    const price = Number(card.match(/<div class="font-bold[^"]*">(\d[\d\s\u00a0]*) ?сум<\/div>/)?.[1].replace(/\D/g, '') || 0);
    if (!link || !price) continue;
    const image = card.match(/url=(https%3A%2F%2Fapi\.idea\.uz[^&"]+)/)?.[1];
    out.push({ title: clean(link[2]), price, url: `https://idea.uz${link[1]}`, image: image ? decodeURIComponent(image) : '' });
  }
  return out;
}

async function get(url: string): Promise<string> {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ArzonOlingBot/1.0)', Accept: 'text/html' }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname}: HTTP ${r.status}`);
  return r.text();
}
const wait = () => new Promise((r) => setTimeout(r, PAUSE_MS));

/** Sahifadagi buyumlarni tekshirish uchun so'z: bazada pishirish panellari elektr plitalar toifasida turadi */
export const pageQuery = (ref: string, fallback: string) => (/varochnye/.test(ref) ? 'pishirish paneli' : fallback);

/** Navbatga qo'yiladigan sahifalar: "texnomart:duhovki" */
export const storePagesOf = (category: string): string[] =>
  (Object.keys(PAGES) as StoreKey[]).flatMap((s) => (PAGES[s][category] || []).map((p) => `${s}:${p}`));

export async function readStorePage(ref: string): Promise<SerpProductItem[]> {
  const [store, slug] = ref.split(':') as [StoreKey, string];
  const found = new Map<string, PageOffer>();
  const add = (list: PageOffer[]) => { const before = found.size; for (const o of list) found.set(o.url, o); return found.size > before; };
  if (store === 'texnomart') {
    for (let page = 1; page <= MAX_PAGES; page++) {
      if (page > 1) await wait();
      if (!add(readTexnomart(await get(`https://texnomart.uz/ru/katalog/${slug}/${page > 1 ? `?page=${page}` : ''}`)))) break;
    }
  } else if (store === 'idea') {
    // Keyingi sahifalari brauzerda yuklanadi, shuning uchun qolgan mahsulotlar brend sahifalaridan olinadi
    const first = await get(`https://idea.uz/category/${slug}`);
    add(readIdea(first));
    const brands = Array.from(new Set(first.match(new RegExp(`/category/${slug}/brand_\\d+-[a-z0-9-]+`, 'g')) || []));
    if (found.size >= 30) for (const b of brands.slice(0, MAX_PAGES - 1)) { await wait(); add(readIdea(await get(`https://idea.uz${b}`))); }
  }
  return Array.from(found.values()).map((o) => ({
    id: o.url, title: o.title, price: String(o.price), priceNumber: o.price, source: NAMES[store], link: o.url, directUrl: o.url, thumbnail: o.image, provider: store,
  }) as unknown as SerpProductItem);
}
