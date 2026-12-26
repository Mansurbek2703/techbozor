/**
 * Aqlli filtrlar uchun: bir texnika turining bazadagi HAMMA yangi takliflari, saqlangan parametrlari bilan.
 * Qidiruv natijasida 1–2 ta taklif bo'lsa ham mijoz brend va xususiyatlarni butun bazadan tanlay oladi.
 */
import { query } from './db';
import { CATALOG_FRESH_DAYS, rowToItem } from './catalog';
import { groupModelsInTurns, modelStoreKey, recordOfGroup, seedOfGroup, storedRows, type SpecRecord } from './product-specs';
import { assessResults, ruleIntent } from './search-quality';
import { attributesOf, facetsFor, type Attrs, type SpecRow } from './smart-filters';
import { getAppliance, typeAccepts } from './appliances';
import { filterBrand } from '@/components/product/brand';
import { pauser, sharedResult } from './chunked';
import type { SerpProductItem } from './serpapi';

/** Brauzerga yuboriladigan ixcham ko'rinish (nomlari qisqa: bir turda mingtagacha taklif bo'ladi) */
export interface TypeOffer extends Pick<SerpProductItem, 'id' | 'title' | 'price' | 'priceNumber' | 'source' | 'storeBadge' | 'link' | 'thumbnail' | 'collectedAt' | 'provider'> { attrs: Attrs }
type Typed = Map<string, Array<{ item: SerpProductItem; rows: SpecRow[] }>>;

const g = globalThis as any;
/** Hamma turlar bitta hisobda: guruhlash (bir model — turli yozilishlar) baribir butun baza ustida bajariladi */
const everything: { get(stale?: boolean): Promise<Typed> } = (g.__type_offers__ ||= sharedResult(async () => {
  const rows = await query(
    `SELECT id,category_key,title,store,price,url,image,brand,ai_found,last_seen
       FROM catalog_offers
      WHERE url <> '' AND price > 0 AND url !~* '^https?://([^/]+\\.)?zoodmall\\.' AND last_seen > now() - make_interval(days => $1::int)
      ORDER BY ai_found, price`,
    [CATALOG_FRESH_DAYS]
  );
  const saved = await query("SELECT product_key, title, specs, sources FROM product_specs WHERE status <> 'working'");
  const pause = pauser();
  const stored = new Map<string, SpecRecord>();
  for (const r of saved) { stored.set(r.product_key, { rows: storedRows(r), sources: Array.isArray(r.sources) ? r.sources : [] }); const p = pause(); if (p) await p; }
  const groups = await groupModelsInTurns(rows as any);
  // Yaroqsiz havola va aksessuarlar guruhga kirmaydi: guruhi yo'q taklif ko'rsatilmaydi
  const byUrl = new Map<string, { type: string; rows: SpecRow[]; keys: string[] }>();
  for (const x of groups) {
    const p = pause(); if (p) await p;
    const specs = recordOfGroup(x, (k) => stored.get(k) || { rows: [], sources: [] }, seedOfGroup(x)).rows;
    for (const u of x.urls) if (!byUrl.has(u)) byUrl.set(u, { type: x.type, rows: specs, keys: [x.key, ...x.also] });
  }
  const out: Typed = new Map();
  for (const r of rows as any[]) {
    const hit = byUrl.get(r.url);
    if (!hit) continue;
    // Bitta manzil ikki modelga tushib qolgan bo'lsa, begona modelning parametrlari berilmaydi
    const key = modelStoreKey(r.title);
    const list = out.get(hit.type) || [];
    list.push({ item: rowToItem(r), rows: key && !hit.keys.includes(key) ? [] : hit.rows });
    out.set(hit.type, list);
  }
  return out;
}, 15 * 60e3));

/** Server ishga tushganda oldindan hisoblab qo'yiladi: birinchi mijoz filtrlarni 13 soniya kutmasin */
export const warmTypeOffers = () => everything.get(true).then(() => undefined);

const MAX = 1200;
const ready = new Map<string, { from: Typed; offers: TypeOffer[] }>();

export async function offersOfType(key: string): Promise<TypeOffer[]> {
  const type = getAppliance(key);
  if (!type?.household) return [];
  const all = await everything.get(true);
  const had = ready.get(key);
  if (had?.from === all) return had.offers;
  const own = Array.from(all.entries()).filter(([t]) => typeAccepts(key, t)).flatMap(([, list]) => list);
  const specs = new Map(own.map((x) => [x.item.id, x.rows]));
  // Oddiy qidiruvdagi tekshiruvning o'zi: g'ilof, ehtiyot qism va shubhali arzon narx bu yerda ham o'tmaydi
  const good = assessResults(own.map((x) => x.item), ruleIntent(type.uz), type.uz).items;
  const facets = facetsFor(key);
  const pause = pauser();
  const offers: TypeOffer[] = [];
  for (const p of good.slice(0, MAX)) {
    const wait = pause(); if (wait) await wait;
    offers.push({
      id: p.id, title: p.title, price: p.price, priceNumber: p.priceNumber, source: p.source, storeBadge: p.storeBadge, link: p.link,
      thumbnail: p.thumbnail, collectedAt: p.collectedAt, provider: p.provider,
      attrs: { ...attributesOf({ title: p.title, source: p.source, specs: specs.get(p.id) }, facets), brand: [filterBrand(p.title)], store: [p.source] },
    });
  }
  ready.set(key, { from: all, offers });
  return offers;
}
