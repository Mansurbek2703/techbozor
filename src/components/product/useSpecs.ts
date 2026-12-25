'use client';

import { useCallback, useEffect, useState } from 'react';

export interface SpecRow { label: string; value: string }
export interface SpecsData {
  brand: string;
  model: string;
  specs: SpecRow[];
  source: string;
  sourceIsOfficial: boolean;
  sources?: Array<{ url: string; official: boolean }>;
  complete?: boolean;
}

const cache = new Map<string, SpecsData>();
const POLL_MS = 4000;
const MAX_POLLS = 50;

/** Mahsulotning to'liq parametrlari. Qidiruv davom etayotganda ham ma'lum qatorlar darhol qaytadi (data), loading=true turadi. */
export function useSpecs(title: string | null, url?: string, category?: string) {
  const [data, setData] = useState<SpecsData | null>(title ? cache.get(title) || null : null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!title) return;
    const hit = cache.get(title);
    if (hit) { setData(hit); return; }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setData(null);
    setLoading(true);
    setError(null);
    const ask = async (poll: number) => {
      try {
        const r = await fetch('/api/specs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, url, category, poll: poll > 0 }) });
        const j = await r.json();
        if (cancelled) return;
        if (!j?.success) { setError(j?.error || 'Parametrlar topilmadi'); setLoading(false); return; }
        setData(j.data);
        if (j.pending && poll < MAX_POLLS) { timer = setTimeout(() => ask(poll + 1), POLL_MS); return; }
        if (j.data?.complete) cache.set(title, j.data);
        else setError('incomplete');
        setLoading(false);
      } catch {
        if (!cancelled) { setError('Tarmoq xatosi'); setLoading(false); }
      }
    };
    void ask(0);
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [title, url, category, attempt]);

  return { data, loading, error, retry };
}
