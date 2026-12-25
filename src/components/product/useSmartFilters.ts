'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SerpProductItem } from '@/lib/serpapi';
import { getAppliance } from '@/lib/appliances';
import { attributesOf, dominantType, facetsFor, facetViews, matches, type Attrs, type Selected, type SpecRow } from '@/lib/smart-filters';
import { detectBrand } from './brand';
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

export function useSmartFilters(products: SerpProductItem[], minPrice: number, maxPrice: number) {
  const [selected, setSelected] = useState<Selected>({});
  const [showUnknown, setShowUnknown] = useState(false);
  const [known, setKnown] = useState<Record<string, SpecRow[]>>({});
  const [loading, setLoading] = useState(false);
  const asked = useRef<Set<string>>(new Set());

  const type = useMemo(() => dominantType(products), [products]);
  const facets = useMemo(() => facetsFor(type), [type]);

  // Sarlavhada yozilmagan parametrlar do'kon sahifasidan (AI'siz) fon rejimida o'qiladi
  useEffect(() => {
    if (!type || !getAppliance(type)?.household) return;
    const main = facets.slice(0, 3);
    const items = products
      .filter((p) => !asked.current.has(p.title))
      .filter((p) => { const a = attributesOf(p, main); return main.some((f) => !a[f.id].length); })
      .slice(0, 24)
      .map((p) => ({ title: p.title, url: productUrl(p) }));
    if (!items.length) return;
    items.forEach((i) => asked.current.add(i.title));
    setLoading(true);
    fetch('/api/specs/known', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) })
      .then((r) => r.json())
      .then((j) => { if (j?.specs) setKnown((k) => ({ ...k, ...j.specs })); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [products, type, facets]);

  const attrs = useMemo(() => {
    const m = new Map<string, Attrs>();
    for (const p of products) m.set(p.id, { ...attributesOf({ ...p, specs: known[p.title] }, facets), brand: [detectBrand(p.title)], store: [p.source] });
    return m;
  }, [products, facets, known]);

  const priced = useMemo(
    () => products.filter((p) => (!minPrice || (p.priceNumber || 0) >= minPrice) && (!maxPrice || (p.priceNumber || 0) <= maxPrice)),
    [products, minPrice, maxPrice]
  );
  const views = useMemo(
    () => facetViews(priced.map((p) => attrs.get(p.id)!), [...facets.slice(0, 1), { id: 'brand', label: 'Brend' }, ...facets.slice(1), { id: 'store', label: 'Do‘kon' }], selected),
    [priced, attrs, facets, selected]
  );
  const { filtered, unknown } = useMemo(() => {
    const yes: SerpProductItem[] = [];
    let n = 0;
    for (const p of priced) {
      const r = matches(attrs.get(p.id)!, selected);
      if (r === 'unknown') n++;
      if (r === 'yes' || (r === 'unknown' && showUnknown)) yes.push(p);
    }
    return { filtered: yes, unknown: n };
  }, [priced, attrs, selected, showUnknown]);

  const reset = useCallback(() => { setSelected({}); setShowUnknown(false); }, []);
  return { type, views, selected, setSelected, showUnknown, setShowUnknown, filtered, unknown, loading, reset, terms: searchTerms(selected) };
}
