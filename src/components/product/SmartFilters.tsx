'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, SlidersHorizontal, X } from 'lucide-react';
import type { FacetView, Selected } from '@/lib/smart-filters';
import { useBackClose } from '@/lib/back-stack';

/** Kompyuterda darhol ko'rinadigan filtrlar va har filtrdagi qiymatlar soni; qolgani tugma bilan ochiladi */
const ROWS = 4;
const VALUES = 9;

type Toggle = (id: string, value: string) => void;

function Options({ facet, selected, toggle, limit }: { facet: FacetView; selected: string[]; toggle: Toggle; limit?: number }) {
  const [all, setAll] = useState(false);
  // Brend va do'konlar ko'p: hozirgi tanlovga mos taklifi yo'qlari joy egallamaydi. Qolgan filtrlarda tartib siljimasin deb so'nik ko'rinadi
  const options = ['brand', 'store'].includes(facet.id) ? facet.options.filter((o) => o.count > 0 || selected.includes(o.value)) : facet.options;
  const list = limit && !all && options.length > limit + 1 ? options.filter((o, i) => i < limit || selected.includes(o.value)) : options;
  const hidden = options.length - list.length;
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={facet.label}>
      {list.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            disabled={!on && o.count === 0}
            onClick={() => toggle(facet.id, o.value)}
            className={`min-h-[44px] lg:min-h-[34px] px-3 rounded-lg border text-sm font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              on ? 'bg-[#4F46E5] border-[#4F46E5] text-white' : 'bg-white border-[#DDE2FB] text-[#334155] hover:border-[#6366F1]'
            }`}
          >
            {o.value} <span className={on ? 'text-white/80' : 'text-[#64748B]'}>{o.count}</span>
          </button>
        );
      })}
      {hidden > 0 && (
        <button type="button" onClick={() => setAll(true)} className="min-h-[44px] lg:min-h-[34px] px-2 text-sm font-bold text-[#4338CA] cursor-pointer">
          Yana {hidden} ta
        </button>
      )}
    </div>
  );
}

/**
 * Aqlli filtrlar: bir vaqtda istalgancha filtr va har filtrda bir nechta qiymat.
 * Kompyuterda filtrlar qatorma-qator birdan ko'rinadi, telefonda bitta oynada; natija har bosishda darhol yangilanadi.
 */
export default function SmartFilters({
  facets,
  selected,
  onChange,
  shown,
  fromQuery,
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
  /** So'rovning o'zida yozilgan va hisobga olingan shartlar (brend, o'lcham) */
  fromQuery: string[];
  /** Tanlangan filtr bo'yicha ma'lumoti yozilmagan takliflar soni */
  unknown: number;
  showUnknown: boolean;
  onShowUnknown: (v: boolean) => void;
  loading: boolean;
  onSearchMore: (() => void) | null;
  searchingMore: boolean;
}) {
  const [more, setMore] = useState(false);
  /** Telefondagi oyna: null — yopiq, aks holda qaysi filtrdan boshlab ochilgani */
  const [sheet, setSheet] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  useBackClose(sheet !== null, () => setSheet(null));
  useEffect(() => {
    if (sheet === null) return;
    body.current?.querySelector(`[data-facet="${sheet}"]`)?.scrollIntoView({ block: 'start' });
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheet(null); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = before; window.removeEventListener('keydown', onKey); };
  }, [sheet]);
  if (!facets.length) return null;

  const active = Object.entries(selected).flatMap(([id, values]) => values.map((value) => ({ id, value })));
  const toggle: Toggle = (id, value) => {
    const cur = selected[id] || [];
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
    const out = { ...selected };
    if (next.length) out[id] = next; else delete out[id];
    onChange(out);
  };
  // Yashirin qatordagi tanlangan filtr ko'rinib turadi
  const rows = facets.filter((f, i) => more || i < ROWS || (selected[f.id] || []).length > 0);
  const hiddenRows = facets.length - rows.length;

  return (
    <section className="bg-white border border-[#E7E9F2] rounded-2xl p-3 sm:p-4 mb-3 space-y-3" aria-label="Aqlli filtrlar">
      <div className="flex items-center gap-2">
        <SlidersHorizontal className="w-4 h-4 text-[#4338CA]" />
        <h3 className="text-sm font-extrabold text-[#0F172A] whitespace-nowrap">Aqlli filtrlar</h3>
        <span className="text-xs text-[#64748B]">bir nechtasini birga tanlang</span>
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6366F1] ml-auto" aria-label="Parametrlar o‘qilmoqda" />}
      </div>

      {/* Telefon: bitta qatorda, bosilsa hamma filtrlar bitta oynada ochiladi */}
      <div className="flex lg:hidden gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {facets.map((f) => {
          const n = (selected[f.id] || []).length;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setSheet(f.id)}
              className={`shrink-0 min-h-[44px] px-3 rounded-xl border text-sm font-bold flex items-center gap-1.5 cursor-pointer ${n ? 'bg-[#EEF0FF] border-[#6366F1] text-[#4338CA]' : 'bg-white border-[#DDE2FB] text-[#334155]'}`}
            >
              {f.label}
              {n > 0 ? <span className="min-w-[20px] h-5 px-1 rounded-full bg-[#4F46E5] text-white text-xs flex items-center justify-center">{n}</span> : <ChevronDown className="w-4 h-4 opacity-60" />}
            </button>
          );
        })}
      </div>

      {/* Kompyuter: filtrlar qatorma-qator, hammasi birdan */}
      <div className="hidden lg:block divide-y divide-[#EEF0F6]">
        {rows.map((f) => (
          <div key={f.id} className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 py-2 first:pt-0">
            <div className="text-sm font-bold text-[#475569] pt-1.5">{f.label}</div>
            <Options facet={f} selected={selected[f.id] || []} toggle={toggle} limit={VALUES} />
          </div>
        ))}
      </div>
      {(hiddenRows > 0 || more) && facets.length > ROWS && (
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="hidden lg:flex items-center gap-1 text-sm font-bold text-[#4338CA] cursor-pointer">
          {more ? 'Kamroq filtr' : `Yana ${hiddenRows} ta filtr`}
          <ChevronDown className={`w-4 h-4 transition-transform ${more ? 'rotate-180' : ''}`} />
        </button>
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
              className="min-h-[36px] pl-3 pr-2 rounded-full bg-[#4F46E5] text-white text-sm font-semibold flex items-center gap-1 cursor-pointer"
            >
              {value} <X className="w-3.5 h-3.5" />
            </button>
          ))}
          <button type="button" onClick={() => onChange({})} className="min-h-[36px] px-2 text-sm font-bold text-[#64748B] hover:text-[#0F172A] underline cursor-pointer">
            Hammasini tozalash
          </button>
        </div>
      )}
      {active.length > 0 && fromQuery.length > 0 && (
        <p className="text-sm text-[#64748B]">So‘rovingizdagi <b className="text-[#334155]">{fromQuery.join(', ')}</b> ham hisobga olindi.</p>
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
          className="min-h-[44px] px-3 rounded-xl border border-[#6366F1] text-[#4338CA] text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {searchingMore && <Loader2 className="w-4 h-4 animate-spin" />}
          Shu filtrlar bilan do‘konlardan yana qidirish
        </button>
      )}

      {sheet !== null && (
        <div className="fixed inset-0 z-[120] lg:hidden flex items-end bg-[#0F172A]/50" onClick={() => setSheet(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filtrlar"
            onClick={(e) => e.stopPropagation()}
            style={{ maxHeight: 'calc(var(--app-h, 100dvh) * 0.9)' }}
            className="w-full bg-white rounded-t-2xl flex flex-col"
          >
            <div className="flex items-center justify-between pl-4 pr-2 py-2 border-b border-[#E7E9F2] shrink-0">
              <h3 className="text-base font-extrabold text-[#0F172A]">Filtrlar</h3>
              <button type="button" onClick={() => setSheet(null)} aria-label="Yopish" className="w-11 h-11 flex items-center justify-center text-[#64748B] cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div ref={body} className="overflow-y-auto overscroll-contain px-4 divide-y divide-[#EEF0F6]">
              {facets.map((f) => (
                <div key={f.id} data-facet={f.id} className="py-3 space-y-2">
                  <div className="text-sm font-bold text-[#0F172A]">{f.label}</div>
                  <Options facet={f} selected={selected[f.id] || []} toggle={toggle} limit={12} />
                </div>
              ))}
            </div>
            <div className="flex gap-2 p-3 border-t border-[#E7E9F2] shrink-0" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}>
              <button type="button" onClick={() => onChange({})} disabled={!active.length} className="min-h-[48px] px-4 rounded-xl border border-[#DDE2FB] text-sm font-bold text-[#475569] disabled:opacity-40 cursor-pointer">Tozalash</button>
              <button type="button" onClick={() => setSheet(null)} className="flex-1 min-h-[48px] rounded-xl bg-[#4F46E5] text-white text-sm font-extrabold cursor-pointer">{shown} ta taklifni ko‘rsatish</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
