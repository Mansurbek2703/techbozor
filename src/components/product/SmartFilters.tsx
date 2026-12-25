'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Loader2, SlidersHorizontal, X } from 'lucide-react';
import type { FacetView, Selected } from '@/lib/smart-filters';

/**
 * Aqlli filtrlar paneli: bir vaqtda istalgancha filtr va har filtrda bir nechta qiymat.
 * Tanlov joriy natijalarni toraytiradi, yangi qidiruv boshlamaydi.
 */
export default function SmartFilters({
  facets,
  selected,
  onChange,
  shown,
  unknown,
  showUnknown,
  onShowUnknown,
  loading,
  onSearchMore,
  searchingMore,
}: {
  facets: FacetView[];
  selected: Selected;
  onChange: (next: Selected) => void;
  shown: number;
  /** Tanlangan filtr bo'yicha ma'lumoti yozilmagan takliflar soni */
  unknown: number;
  showUnknown: boolean;
  onShowUnknown: (v: boolean) => void;
  loading: boolean;
  onSearchMore: (() => void) | null;
  searchingMore: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  // Birinchi ko'rinishda eng muhim filtr (o'lcham) ochiq turadi
  const first = facets.find((f) => f.id !== 'brand' && f.id !== 'store')?.id || facets[0]?.id || null;
  useEffect(() => { if (!touched) setOpen(first); }, [first, touched]);
  if (!facets.length) return null;

  const active = Object.entries(selected).flatMap(([id, values]) => values.map((value) => ({ id, value })));
  const toggle = (id: string, value: string) => {
    const cur = selected[id] || [];
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
    const out = { ...selected };
    if (next.length) out[id] = next; else delete out[id];
    onChange(out);
  };
  const current = facets.find((f) => f.id === open);

  return (
    <section className="bg-white border border-[#E7E9F2] rounded-2xl p-3 sm:p-4 mb-3 space-y-3" aria-label="Aqlli filtrlar">
      <div className="flex items-center gap-2">
        <SlidersHorizontal className="w-4 h-4 text-[#4338CA]" />
        <h3 className="text-sm font-extrabold text-[#0F172A] whitespace-nowrap">Aqlli filtrlar</h3>
        <span className="text-xs text-[#64748B]">bir nechtasini tanlang</span>
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6366F1] ml-auto" aria-label="Parametrlar o‘qilmoqda" />}
      </div>

      <div className="flex gap-2 overflow-x-auto sm:flex-wrap pb-1 -mx-1 px-1">
        {facets.map((f) => {
          const n = (selected[f.id] || []).length;
          const isOpen = open === f.id;
          return (
            <button
              key={f.id}
              type="button"
              aria-expanded={isOpen}
              onClick={() => { setTouched(true); setOpen(isOpen ? null : f.id); }}
              className={`shrink-0 min-h-[40px] px-3 rounded-xl border text-sm font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                n ? 'bg-[#EEF0FF] border-[#6366F1] text-[#4338CA]' : isOpen ? 'bg-[#F7F8FC] border-[#94A3B8] text-[#0F172A]' : 'bg-white border-[#DDE2FB] text-[#334155] hover:border-[#6366F1]'
              }`}
            >
              {f.label}
              {n > 0 && <span className="min-w-[20px] h-5 px-1 rounded-full bg-[#4F46E5] text-white text-xs flex items-center justify-center">{n}</span>}
              <ChevronDown className={`w-4 h-4 opacity-60 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
          );
        })}
      </div>

      {current && (
        <div className="flex flex-wrap gap-2 rounded-xl bg-[#F7F8FC] p-2.5" role="group" aria-label={current.label}>
          {current.options.map((o) => {
            const on = (selected[current.id] || []).includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                disabled={!on && o.count === 0}
                onClick={() => toggle(current.id, o.value)}
                className={`min-h-[36px] px-3 rounded-lg border text-sm font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  on ? 'bg-[#4F46E5] border-[#4F46E5] text-white' : 'bg-white border-[#E2E8F0] text-[#334155] hover:border-[#6366F1]'
                }`}
              >
                {o.value} <span className={on ? 'text-white/80' : 'text-[#64748B]'}>{o.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-sm font-bold text-[#0F172A]">{shown} ta mos:</span>
          {active.map(({ id, value }) => (
            <button
              key={`${id}:${value}`}
              type="button"
              onClick={() => toggle(id, value)}
              aria-label={`${value} filtrini olib tashlash`}
              className="min-h-[32px] pl-2.5 pr-2 rounded-full bg-[#4F46E5] text-white text-sm font-semibold flex items-center gap-1 cursor-pointer"
            >
              {value} <X className="w-3.5 h-3.5" />
            </button>
          ))}
          <button type="button" onClick={() => onChange({})} className="min-h-[32px] px-2 text-sm font-bold text-[#64748B] hover:text-[#0F172A] underline cursor-pointer">
            Hammasini tozalash
          </button>
        </div>
      )}

      {active.length > 0 && unknown > 0 && (
        <label className="flex items-start gap-2 text-sm text-[#475569] cursor-pointer">
          <input type="checkbox" checked={showUnknown} onChange={(e) => onShowUnknown(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#4F46E5]" />
          <span>Yana {unknown} ta taklifda bu ma’lumot do‘kon tomonidan yozilmagan. Ularni ham ko‘rsatish</span>
        </label>
      )}

      {onSearchMore && (
        <button
          type="button"
          onClick={onSearchMore}
          disabled={searchingMore}
          className="min-h-[40px] px-3 rounded-xl border border-[#6366F1] text-[#4338CA] text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {searchingMore && <Loader2 className="w-4 h-4 animate-spin" />}
          Shu filtrlar bilan do‘konlardan yana qidirish
        </button>
      )}
    </section>
  );
}
