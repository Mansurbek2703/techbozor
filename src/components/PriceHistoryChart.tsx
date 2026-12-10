'use client';

import React, { useEffect, useState } from 'react';

interface DailyPoint { day: string; price: number }

const fmt = (n: number) => `${Math.round(n).toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`;
const fmtDay = (d: string) => {
  const dt = new Date(`${d}T00:00:00`);
  return dt.toLocaleDateString('uz-UZ', { day: 'numeric', month: 'short' });
};

/**
 * Narx grafigi FAQAT bazadagi haqiqiy kuzatuvlardan (price_history) chiziladi.
 * 2 kundan kam ma'lumot bo'lsa chiziq chizilmaydi — o'rniga "yig'ilmoqda" deb ochiq aytiladi.
 */
export default function PriceHistoryChart({ title }: { title: string }) {
  const [daily, setDaily] = useState<DailyPoint[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!title) return;
    let cancelled = false;
    setDaily(null);
    setError(false);
    fetch(`/api/price-history?q=${encodeURIComponent(title)}&days=90`)
      .then((r) => r.json())
      .then((j) => { if (!cancelled) j?.success ? setDaily(j.data.daily) : setError(true); })
      .catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [title]);

  if (error) {
    return <div className="pi-plot flex items-center justify-center text-[12px] text-[#64748B]">Narx tarixi hozircha mavjud emas</div>;
  }
  if (!daily) {
    return <div className="pi-plot flex items-center justify-center text-[12px] text-[#94A3B8]">Narx tarixi yuklanmoqda…</div>;
  }
  if (daily.length < 2) {
    return (
      <div className="pi-plot flex flex-col items-center justify-center text-center px-4">
        <span className="text-[12px] font-bold text-[#475569]">Narx tarixi yig‘ilmoqda</span>
        <span className="text-[11px] text-[#64748B] mt-1">
          {daily.length === 1 ? `Bugun kuzatildi: ${fmt(daily[0].price)}. ` : ''}Grafik kamida 2 kunlik real kuzatuvdan keyin ko‘rinadi.
        </span>
      </div>
    );
  }

  const W = 600, H = 140, PAD = 14;
  const prices = daily.map((d) => d.price);
  const min = Math.min(...prices), max = Math.max(...prices);
  const span = max - min || 1;
  const t0 = Date.parse(daily[0].day), t1 = Date.parse(daily[daily.length - 1].day);
  const tspan = t1 - t0 || 1;
  const pts = daily.map((d) => [
    PAD + ((Date.parse(d.day) - t0) / tspan) * (W - 2 * PAD),
    PAD + (1 - (d.price - min) / span) * (H - 2 * PAD),
  ]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];

  return (
    <div className="pi-plot">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-full" role="img"
        aria-label={`Narx tarixi: ${daily.length} kun, eng past ${fmt(min)}, eng yuqori ${fmt(max)}`}>
        <defs>
          <linearGradient id="piFillGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366F1" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${last[0].toFixed(1)},${H} L${pts[0][0].toFixed(1)},${H} Z`} fill="url(#piFillGrad)" />
        <path d={line} fill="none" stroke="#6366F1" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {pts.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i === pts.length - 1 ? 5 : 2.5} fill="#6366F1" stroke="#fff" strokeWidth="1.5">
            <title>{`${fmtDay(daily[i].day)}: ${fmt(daily[i].price)}`}</title>
          </circle>
        ))}
      </svg>
      <div className="absolute top-1 left-2 text-[10px] font-bold text-[#64748B]">{fmt(max)}</div>
      <div className="absolute bottom-2 left-2 text-[10px] font-bold text-[#64748B]">{fmt(min)}</div>
      <div className="pi-x">
        <span>{fmtDay(daily[0].day)}</span>
        <span>{daily.length} kunlik kuzatuv</span>
        <span>{fmtDay(daily[daily.length - 1].day)}</span>
      </div>
    </div>
  );
}
