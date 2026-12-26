'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SerpProductItem } from '@/lib/serpapi';
import { getAppliance } from '@/lib/appliances';
import { attributesOf, dominantType, facetsFor, facetViews, matches, type Attrs, type Selected, type SpecRow } from '@/lib/smart-filters';
import type { TypeOffer } from '@/lib/type-offers';
import { filterBrand, OTHER_BRAND } from './brand';
import { productUrl } from './model-key';

/** Do'kon qidiruviga qo'shsa bo'ladigan so'zlar (oraliqlar — "300–399 litr" — qidiruv so'zi bo'lmaydi) */
function searchTerms(selected: Selected): string {
  const out: string[] = [];
  for (const [id, values] of Object.entries(selected)) {
    if (values.length !== 1 || id === 'store') continue;
    const v = values[0];
    if (id === 'brand') out.unshift(v);
    else if (['frost', 'load', 'doors', 'panel', 'res', 'mem'].includes(id) && !/(gacha|katta)/.test(v)) out.push(v);
    else if (id === 'inverter' && v === 'Inverter') out.push('inverter');
    else if (id === 'size') { const m = v.match(/^(\d+)"$/); if (m) out.push(`${m[1]} dyuym`); }
  }
  return out.join(' ');
}

/** Bir turning bazadagi takliflari sahifa davomida bir marta yuklanadi */
const typeOffers = new Map<string, Promise<TypeOffer[]>>();
export function loadType(key: string): Promise<TypeOffer[]> {
  let job = typeOffers.get(key);
  if (!job) {
    job = fetch(`/api/catalog/type?key=${encodeURIComponent(key)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => (Array.isArray(j?.offers) ? j.offers : []));
    typeOffers.set(key, job);
    job.catch(() => typeOffers.delete(key));
  }
  return job;
}

/** So'rovning o'zida yozilgan shartlar ("Samsung televizor 43") bazadan qo'shiladigan takliflarga ham qo'llanadi */
export function askedIn(query: string, facets: ReturnType<typeof facetsFor>): Selected {
  const out: Selected = {};
  for (const [id, v] of Object.entries(attributesOf({ title: query, source: '' }, facets))) if (v.length) out[id] = v;
  const brand = filterBrand(query);
  if (brand !== OTHER_BRAND) out.brand = [brand];
  return out;
}
const sameOffer = (p: { source: string; title: string }) => `${p.source}|${p.title}`.toLowerCase();

const knownSpecs = new Map<string, Promise<SpecRow[]>>();
/**
 * Asosiy parametri nomida ham, bazadagi shu taklifda ham yo'q takliflar uchun saqlangan parametrlar (AI'siz).
 * Bitta nom bir marta so'raladi; server bir so'rovda 24 tasini oladi.
 */
export async function loadKnown(products: SerpProductItem[], type: string, offers: TypeOffer[]): Promise<Record<string, SpecRow[]>> {
  const main = facetsFor(type).slice(0, 3);
  const attrs = attrsOfAll(products, main, {}, offers);
  const need = products.filter((p) => main.some((f) => !attrs.get(p.id)![f.id].length));
  const ask = need.filter((p) => !knownSpecs.has(p.title));
  for (let i = 0; i < ask.length; i += 24) {
    const part = ask.slice(i, i + 24);
    const job: Promise<Record<string, SpecRow[]>> = fetch('/api/specs/known', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: part.map((p) => ({ title: p.title, url: productUrl(p) })) }) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => j?.specs || {})
      // Uzilishda keyingi safar qayta so'raladi
      .catch(() => { part.forEach((p) => knownSpecs.delete(p.title)); return {}; });
    for (const p of part) knownSpecs.set(p.title, job.then((specs) => specs[p.title] || []));
  }
  const out: Record<string, SpecRow[]> = {};
  await Promise.all(need.map(async (p) => { const rows = await knownSpecs.get(p.title); if (rows?.length) out[p.title] = rows; }));
  return out;
}

/** Qidiruv natijalarining filtr qiymatlari. Nomida ham, parametrlarida ham yo'g'i bazadagi shu taklifning o'zidan olinadi */
export function attrsOfAll(products: SerpProductItem[], facets: ReturnType<typeof facetsFor>, known: Record<string, SpecRow[]>, offers: TypeOffer[]): Map<string, Attrs> {
  const saved = new Map<string, Attrs>();
  for (const o of offers) { saved.set(sameOffer(o), o.attrs); saved.set(o.link, o.attrs); }
  const m = new Map<string, Attrs>();
  for (const p of products) {
    const own = attributesOf({ ...p, specs: known[p.title] }, facets);
    const twin = saved.get(productUrl(p)) || saved.get(sameOffer(p));
    if (twin) for (const f of facets) if (!own[f.id].length && twin[f.id]?.length) own[f.id] = twin[f.id];
    m.set(p.id, { ...own, brand: [filterBrand(p.title)], store: [p.source] });
  }
  return m;
}

/** Bazadagi shu turdagi takliflardan qidiruv natijalarida yo'qlari */
export function restOfType(products: SerpProductItem[], offers: TypeOffer[], min = 0, max = 0): TypeOffer[] {
  const seen = new Set(products.flatMap((p) => [sameOffer(p), productUrl(p)]));
  return offers.filter((o) => (!min || (o.priceNumber || 0) >= min) && (!max || (o.priceNumber || 0) <= max) && !seen.has(sameOffer(o)) && !seen.has(o.link));
}

/**
 * Bir vaqtda istalgancha filtr. Tanlanmaguncha faqat qidiruv natijalari ko'rinadi; filtr yoki narx tanlangach, shu turdagi
 * bazadagi mos takliflar ham qo'shiladi — natija 1 ta bo'lsa ham mijoz brend va xususiyatlarni tanlay oladi.
 */
export function useSmartFilters(products: SerpProductItem[], minPrice: number, maxPrice: number, query = '', budget = 0) {
  const [selected, setSelected] = useState<Selected>({});
  const [showUnknown, setShowUnknown] = useState(false);
  const [known, setKnown] = useState<Record<string, SpecRow[]>>({});
  const [loading, setLoading] = useState(false);

  const type = useMemo(() => dominantType(products), [products]);
  const facets = useMemo(() => facetsFor(type), [type]);

  // Sarlavhada yozilmagan parametrlar do'kon sahifasidan (AI'siz) fon rejimida o'qiladi
  useEffect(() => {
    if (!type || !getAppliance(type)?.household) return;
    let off = false;
    setLoading(true);
    loadType(type).catch(() => [])
      .then((offers) => loadKnown(products, type, offers))
      .then((specs) => { if (!off && Object.keys(specs).length) setKnown((k) => ({ ...k, ...specs })); })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [products, type]);

  const household = Boolean(type && getAppliance(type)?.household);
  const [pool, setPool] = useState<{ type: string; offers: TypeOffer[] } | null>(null);
  useEffect(() => {
    if (!type || !household) return;
    let off = false;
    loadType(type).then((offers) => { if (!off) setPool({ type, offers }); }).catch(() => {});
    return () => { off = true; };
  }, [type, household]);
  const base = useMemo(() => askedIn(query, facets), [query, facets]);

  const offers = useMemo(() => (pool && pool.type === type ? pool.offers : []), [pool, type]);
  const attrs = useMemo(() => attrsOfAll(products, facets, known, offers), [products, facets, known, offers]);

  const priced = useMemo(
    () => products.filter((p) => (!minPrice || (p.priceNumber || 0) >= minPrice) && (!maxPrice || (p.priceNumber || 0) <= maxPrice)),
    [products, minPrice, maxPrice]
  );
  // Bazadagi takliflar: natijalarda bori takrorlanmaydi, narx oralig'i (yoki so'rovdagi byudjet) ularga ham tegishli
  const extra = useMemo(() => restOfType(products, offers, minPrice, maxPrice || budget), [offers, products, minPrice, maxPrice, budget]);
  const views = useMemo(
    () => facetViews(priced.map((p) => attrs.get(p.id)!), [...facets.slice(0, 1), { id: 'brand', label: 'Brend' }, ...facets.slice(1), { id: 'store', label: 'Do‘kon' }], selected, { all: extra.map((o) => o.attrs), base }),
    [priced, attrs, facets, selected, extra, base]
  );
  const active = Object.keys(selected).length > 0 || minPrice > 0 || maxPrice > 0;
  const { filtered, unknown } = useMemo(() => {
    const yes: SerpProductItem[] = [];
    let n = 0;
    const take = (p: SerpProductItem, a: Attrs, want: Selected) => {
      const r = matches(a, want);
      if (r === 'unknown') n++;
      if (r === 'yes' || (r === 'unknown' && showUnknown)) yes.push(p);
    };
    for (const p of priced) take(p, attrs.get(p.id)!, selected);
    if (active) for (const { attrs: a, ...o } of extra) take(o as SerpProductItem, a, { ...base, ...selected });
    return { filtered: yes, unknown: n };
  }, [priced, attrs, selected, showUnknown, extra, base, active]);
  // So'rovdan olingan va hozir boshqa qiymatga almashtirilmagan shartlar — panelda aytib qo'yiladi
  const fromQuery = active && extra.length ? Object.entries(base).filter(([id]) => !selected[id]).flatMap(([, v]) => v) : [];

  const reset = useCallback(() => { setSelected({}); setShowUnknown(false); }, []);
  return { type, views, selected, setSelected, showUnknown, setShowUnknown, filtered, unknown, loading, reset, fromQuery, terms: searchTerms(selected) };
}
