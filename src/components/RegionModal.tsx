'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, MapPin, Search, X } from 'lucide-react';
import { UZBEKISTAN_REGIONS } from '@/types';
import { getDistricts } from '@/lib/districts';
import { useBackClose } from '@/lib/back-stack';

/** Apostrof turlari va katta-kichik harf qidiruvga xalaqit bermasin */
const norm = (v: string) => v.toLowerCase().replace(/['‘’ʻʼ`]/g, '');

/** Hudud tanlash: avval viloyat, keyin tuman yoki shahar. Ikkalasi tanlangandagina saqlanadi. */
export default function RegionModal({
  region,
  district,
  startAtDistrict,
  onSelect,
  onClose,
}: {
  region: string;
  district: string;
  /** Viloyat avval tanlangan, faqat tuman yetishmaydi */
  startAtDistrict?: boolean;
  onSelect: (region: string, district: string) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(startAtDistrict && getDistricts(region).length ? region : null);
  const [filter, setFilter] = useState('');
  useBackClose(true, onClose);
  // Tuman ro'yxatida «Orqaga» viloyatlarga qaytaradi
  useBackClose(picked !== null, () => { setPicked(null); setFilter(''); });

  const groups = useMemo(() => {
    const list = getDistricts(picked || '').filter((d) => norm(d).includes(norm(filter.trim())));
    return [
      { title: 'Shaharlar', items: list.filter((d) => d.endsWith(' shahri')) },
      { title: 'Tumanlar', items: list.filter((d) => !d.endsWith(' shahri')) },
    ].filter((g) => g.items.length > 0);
  }, [picked, filter]);

  const row = (on: boolean) =>
    `w-full min-h-[52px] px-4 py-3 rounded-2xl border text-left text-base font-semibold flex items-center justify-between gap-2 ${
      on ? 'border-[#4F46E5] bg-[#EEF0FF] text-[#3730A3]' : 'border-[#E2E5F0] bg-white text-[#1E293B] active:bg-[#F1F3FB]'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Hududni tanlash"
        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl h-[88dvh] sm:h-auto sm:max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 pb-4 border-b border-[#E7E9F2] space-y-4">
          <div className="flex items-start gap-3">
            {picked ? (
              <button type="button" onClick={() => { setPicked(null); setFilter(''); }} aria-label="Viloyatlarga qaytish" className="w-11 h-11 shrink-0 rounded-xl bg-[#F1F3FB] flex items-center justify-center text-[#334155]">
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <span className="w-11 h-11 shrink-0 rounded-xl bg-[#EEF0FF] text-[#4F46E5] flex items-center justify-center"><MapPin className="w-5 h-5" /></span>
            )}
            <div className="flex-1 min-w-0">
              <h3 className="text-xl font-extrabold text-[#0F172A] leading-tight">{picked ? 'Tuman yoki shaharni tanlang' : 'Viloyatni tanlang'}</h3>
              <p className="text-sm text-[#64748B] mt-1">{picked || 'Keyin tuman yoki shaharni tanlaysiz'}</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Yopish" className="w-11 h-11 shrink-0 rounded-xl text-[#64748B] active:bg-[#F1F3FB] flex items-center justify-center">
              <X className="w-5 h-5" />
            </button>
          </div>
          {picked && (
            <label className="flex items-center gap-2 px-4 rounded-2xl border border-[#D5D9EA] focus-within:border-[#4F46E5]">
              <Search className="w-5 h-5 text-[#64748B] shrink-0" />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Nomini yozib toping" aria-label="Tuman yoki shahar nomi" className="w-full py-3 text-base outline-none bg-transparent" />
            </label>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-5 pt-4">
          {!picked ? (
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5">
              {(UZBEKISTAN_REGIONS as string[]).map((r) => (
                <button key={r} type="button" onClick={() => setPicked(r)} className={row(region === r && Boolean(district))}>
                  <span>
                    {r}
                    {region === r && district && <span className="block text-sm font-medium">{district}</span>}
                  </span>
                  <ChevronRight className="w-5 h-5 shrink-0 opacity-50" />
                </button>
              ))}
            </div>
          ) : groups.length === 0 ? (
            <p className="text-base text-[#475569] text-center py-8">Bunday tuman yoki shahar topilmadi. Nomini boshqacha yozib ko‘ring.</p>
          ) : (
            <div className="space-y-5">
              {groups.map((g) => (
                <div key={g.title}>
                  <h4 className="text-sm font-bold text-[#64748B] mb-2">{g.title}</h4>
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5">
                    {g.items.map((d) => {
                      const on = region === picked && district === d;
                      return (
                        <button key={d} type="button" onClick={() => onSelect(picked, d)} className={row(on)}>
                          {d}
                          {on && <Check className="w-5 h-5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
