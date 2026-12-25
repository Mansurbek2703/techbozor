'use client';

import { useEffect, useRef, useState } from 'react';

const pad = (n: number) => String(n).padStart(2, '0');

/** Telefon soati noto'g'ri bo'lsa ham sanoq to'g'ri chiqishi uchun: server vaqti bilan farq (ms) */
export function clockOffset(serverTime?: string): number {
  const t = serverTime ? new Date(serverTime).getTime() : NaN;
  return Number.isFinite(t) ? t - Date.now() : 0;
}

/** Har soniyada yangilanadigan qolgan vaqt (ms). Tugagan paytda onEnd bir marta chaqiriladi. */
export function useTimeLeft(expiresAt: string, offset = 0, onEnd?: () => void): number {
  const end = new Date(expiresAt).getTime();
  const calc = () => Math.max(0, (Number.isFinite(end) ? end : 0) - (Date.now() + offset));
  const [left, setLeft] = useState(calc);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  useEffect(() => {
    let wasRunning = calc() > 0;
    const tick = () => {
      const ms = calc();
      setLeft(ms);
      if (ms <= 0) {
        clearInterval(timer);
        if (wasRunning) endRef.current?.();
        wasRunning = false;
      }
    };
    const timer = setInterval(tick, 1000);
    tick();
    // Ilova fonda turganda taymer sekinlashadi: qaytilganda darhol to'g'rilanadi
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [end, offset]);
  return left;
}

/** Qator ichidagi qisqa ko'rinish: 13:42:07 */
export function CountdownText({ expiresAt, offset, onEnd, ended = 'vaqt tugadi' }: { expiresAt: string; offset?: number; onEnd?: () => void; ended?: string }) {
  const left = useTimeLeft(expiresAt, offset, onEnd);
  if (left <= 0) return <span>{ended}</span>;
  const s = Math.ceil(left / 1000);
  return <span className="tabular-nums">{pad(Math.floor(s / 3600))}:{pad(Math.floor((s % 3600) / 60))}:{pad(s % 60)}</span>;
}

/** Xaridor sahifasidagi katta teskari sanoq: takliflar qabul qilish tugashigacha qolgan vaqt */
export function OfferCountdown({ createdAt, expiresAt, offset, onEnd }: { createdAt: string; expiresAt: string; offset?: number; onEnd?: () => void }) {
  const left = useTimeLeft(expiresAt, offset, onEnd);
  const total = Math.max(1, new Date(expiresAt).getTime() - new Date(createdAt).getTime());
  const share = Math.min(1, left / total);
  const s = Math.ceil(left / 1000);
  const urgent = left < 60 * 60 * 1000;
  const parts: Array<[number, string]> = [
    [Math.floor(s / 3600), 'soat'],
    [Math.floor((s % 3600) / 60), 'daqiqa'],
    [s % 60, 'soniya'],
  ];
  return (
    <section className={`rounded-3xl p-5 text-white ${urgent ? 'bg-orange-700' : 'bg-brand-700'}`} aria-label="Takliflar qabul qilish tugashigacha qolgan vaqt">
      <p className="text-base font-semibold">{left > 0 ? 'Takliflar qabul qilish tugashiga qoldi' : 'Takliflar qabul qilish vaqti tugadi'}</p>
      <div className="mt-3 flex items-start gap-2" role="timer">
        {parts.map(([n, label], i) => (
          <div key={label} className="flex items-start gap-2">
            {i > 0 && <span className="text-4xl font-extrabold leading-none opacity-60" aria-hidden>:</span>}
            <div className="text-center min-w-[3.6rem]">
              <div className="text-[2.75rem] font-extrabold leading-[0.9] tabular-nums">{pad(n)}</div>
              <div className="mt-2 text-sm font-medium text-white/85">{label}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 h-2 rounded-full bg-white/25 overflow-hidden">
        <div className="h-full rounded-full bg-white transition-[width] duration-1000 ease-linear motion-reduce:transition-none" style={{ width: `${share * 100}%` }} />
      </div>
    </section>
  );
}
