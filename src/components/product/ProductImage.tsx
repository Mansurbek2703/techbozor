'use client';

import { useEffect, useState } from 'react';

const PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 24 24' fill='none' stroke='%2394A3B8' stroke-width='1.5'%3E%3Cpath d='M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z'/%3E%3Cline x1='3' y1='6' x2='21' y2='6'/%3E%3Cpath d='M16 10a4 4 0 0 1-8 0'/%3E%3C/svg%3E";

function normalize(src?: string): string {
  const s = String(src || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('http://')) return s.replace(/^http:/, 'https:');
  return s;
}

/**
 * Mahsulot rasmi: avval to‘g‘ridan-to‘g‘ri, ochilmasa server proksisi orqali (do‘kon hotlink himoyasi uchun),
 * u ham bo‘lmasa neytral belgi. Singan rasm belgisi hech qachon ko‘rinmaydi.
 */
export default function ProductImage({ src, alts, alt, className }: { src?: string; alts?: string[]; alt: string; className?: string }) {
  // Nomzod manzillar: asosiy rasm, muqobil rasmlar, so‘ng har birining server proksisi
  const directs = Array.from(new Set([src, ...(alts || [])].map(normalize).filter(Boolean))).slice(0, 4);
  const candidates = [...directs, ...directs.filter((u) => u.startsWith('https://')).map((u) => `/api/img?u=${encodeURIComponent(u)}`)];
  const key = candidates.join('|');
  const [idx, setIdx] = useState(0);
  useEffect(() => setIdx(0), [key]);
  const failed = idx >= candidates.length;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={failed ? PLACEHOLDER : candidates[idx]}
      alt={failed ? '' : alt}
      className={className}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setIdx((i) => (i < candidates.length ? i + 1 : i))}
    />
  );
}
