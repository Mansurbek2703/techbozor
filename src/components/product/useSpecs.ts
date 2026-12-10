'use client';

import { useEffect, useState } from 'react';

export interface SpecRow { label: string; value: string }
export interface SpecsData { brand: string; model: string; specs: SpecRow[]; source: string; sourceIsOfficial: boolean }

const cache = new Map<string, SpecsData | null>();

/** Mahsulotning to'liq parametrlari (rasmiy brend saytidan, AI web qidiruv orqali) */
export function useSpecs(title: string | null, url?: string) {
  const [data, setData] = useState<SpecsData | null>(title && cache.has(title) ? cache.get(title)! : null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!title) return;
    if (cache.has(title)) {
      setData(cache.get(title)!);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch('/api/specs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, url }) })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j?.success) {
          cache.set(title, j.data);
          setData(j.data);
        } else setError(j?.error || 'Parametrlar topilmadi');
      })
      .catch(() => !cancelled && setError('Tarmoq xatosi'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [title, url]);

  return { data, loading, error };
}
