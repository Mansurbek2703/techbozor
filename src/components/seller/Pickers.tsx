'use client';

import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Plus, Search, X } from 'lucide-react';
import { UZBEKISTAN_REGIONS } from '@/types';
import { REGION_DISTRICTS, districtKey } from '@/lib/districts';
import { SPECIALTY_OPTIONS, SPECIALTY_GROUPS, makeCustomSpecialty, specialtyLabel, normalizeText } from '@/lib/specialties';

const chip = (on: boolean) =>
  `px-3 py-2 rounded-xl text-xs font-bold border transition text-left ${
    on ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
  }`;

/**
 * Viloyatlar (+ "Hammasini belgilash") va har bir tanlangan viloyat uchun ixtiyoriy tumanlar.
 * Viloyatda tuman tanlanmasa — butun viloyat bo'ylab ishlaydi.
 */
export function RegionDistrictPicker({
  regions,
  districts,
  onChange,
}: {
  regions: string[];
  districts: string[];
  onChange: (regions: string[], districts: string[]) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  // Tumanlar bo‘limi sukut bo‘yicha yopiq: ko‘p viloyat tanlanganda sahifa cho‘zilib ketmasin
  const [showDistricts, setShowDistricts] = useState(districts.length > 0);
  const all = UZBEKISTAN_REGIONS as string[];
  const allOn = regions.length === all.length;

  const toggleRegion = (r: string) => {
    if (regions.includes(r)) {
      onChange(regions.filter((x) => x !== r), districts.filter((d) => !d.startsWith(`${r}|`)));
      if (open === r) setOpen(null);
    } else {
      onChange([...regions, r], districts);
    }
  };

  const toggleDistrict = (r: string, d: string) => {
    const k = districtKey(r, d);
    onChange(regions, districts.includes(k) ? districts.filter((x) => x !== k) : [...districts, k]);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-slate-500">{regions.length} ta viloyat tanlandi</span>
        <button
          type="button"
          onClick={() => (allOn ? onChange([], []) : onChange([...all], districts))}
          className="px-3 py-1.5 rounded-lg text-xs font-bold border border-brand-600 text-brand-700 hover:bg-brand-50"
        >
          {allOn ? 'Hammasini olib tashlash' : '✓ Hammasini belgilash'}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {all.map((r) => (
          <button key={r} type="button" onClick={() => toggleRegion(r)} className={chip(regions.includes(r))}>
            {regions.includes(r) ? '✅ ' : ''}
            {r}
          </button>
        ))}
      </div>

      {regions.length > 0 && (
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => setShowDistricts(!showDistricts)}
            aria-expanded={showDistricts}
            className="w-full flex items-center justify-between gap-2 text-left px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
          >
            <span className="text-xs font-bold text-slate-700">
              Tumanlarni aniqlashtirish{' '}
              <span className="font-normal text-slate-500">
                (ixtiyoriy{districts.length > 0 ? ` · ${districts.length} ta tuman tanlangan` : ' · hozir butun viloyatlar bo‘ylab'})
              </span>
            </span>
            {showDistricts ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
          </button>
          {showDistricts && regions.map((r) => {
            const picked = districts.filter((d) => d.startsWith(`${r}|`));
            const list = REGION_DISTRICTS[r] || [];
            const isOpen = open === r;
            return (
              <div key={r} className="border border-slate-200 rounded-xl bg-white">
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : r)}
                  className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-bold text-slate-700"
                >
                  <span>
                    {r}: <span className="text-brand-700">{picked.length === 0 ? 'butun viloyat' : `${picked.length} ta tuman`}</span>
                  </span>
                  {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {isOpen && (
                  <div className="px-3 pb-3 space-y-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="text-[11px] font-bold text-brand-700 underline"
                        onClick={() => onChange(regions, [...districts.filter((d) => !d.startsWith(`${r}|`)), ...list.map((d) => districtKey(r, d))])}
                      >
                        Barcha tumanlarni belgilash
                      </button>
                      {picked.length > 0 && (
                        <button
                          type="button"
                          className="text-[11px] font-bold text-slate-500 underline"
                          onClick={() => onChange(regions, districts.filter((d) => !d.startsWith(`${r}|`)))}
                        >
                          Tozalash (butun viloyat)
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {list.map((d) => {
                        const on = districts.includes(districtKey(r, d));
                        return (
                          <button key={d} type="button" onClick={() => toggleDistrict(r, d)} className={chip(on) + ' !py-1.5 !text-[11px]'}>
                            {on ? '✓ ' : ''}
                            {d}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Tayyor yo'nalishlar texnika guruhlariga bo'lingan (yirik maishiy, iqlim, oshxona, uy, elektronika), so'ng brendlar.
 * Har bir guruh yig'iladi/ochiladi va «Hammasini belgilash» tugmasiga ega; ro'yxatda yo'g'ini sotuvchi o'zi qo'shadi.
 */
export function SpecialtyPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('');
  const [custom, setCustom] = useState('');
  const [openGroup, setOpenGroup] = useState<string | null>(SPECIALTY_GROUPS[0]?.title || null);
  const searching = q.trim().length > 0;
  const groups = useMemo(() => {
    const needle = normalizeText(q).trim();
    const filtered = SPECIALTY_OPTIONS.filter((o) => !needle || normalizeText(o.label).includes(needle));
    const map = new Map<string, typeof filtered>();
    for (const o of filtered) map.set(o.group, [...(map.get(o.group) || []), o]);
    // Belgilangan tartibda: avval texnika guruhlari, keyin brendlar; ro'yxatda yo'q guruh bo'lsa oxirida
    const known = SPECIALTY_GROUPS.filter((g) => map.has(g.title)).map((g) => ({ ...g, list: map.get(g.title)! }));
    const rest = Array.from(map.entries())
      .filter(([title]) => !SPECIALTY_GROUPS.some((g) => g.title === title))
      .map(([title, list]) => ({ title, icon: '📦', kind: list[0].kind, list }));
    return [...known, ...rest];
  }, [q]);
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const addCustom = () => {
    const id = makeCustomSpecialty(custom);
    if (id && !value.includes(id)) onChange([...value, id]);
    setCustom('');
  };
  const customs = value.filter((v) => v.startsWith('custom:'));

  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-brand-50 border border-brand-200 text-[11px] font-bold text-brand-800">
              {specialtyLabel(v)}
              <button type="button" onClick={() => toggle(v)} aria-label="Olib tashlash">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Qidirish: konditsioner, Artel, LG televizor..."
          className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:bg-white"
        />
      </div>
      <div className="space-y-2">
        {groups.map((g) => {
          const ids = g.list.map((o) => o.id);
          const picked = ids.filter((id) => value.includes(id)).length;
          const allOn = picked === ids.length;
          const isOpen = searching || openGroup === g.title;
          return (
            <div key={g.title} className="border border-slate-200 rounded-xl bg-white">
              <button
                type="button"
                onClick={() => setOpenGroup(openGroup === g.title ? null : g.title)}
                aria-expanded={isOpen}
                className="w-full flex items-center gap-2 px-3 py-3 text-left"
              >
                <span className="text-base shrink-0">{g.icon}</span>
                <span className="flex-1 text-[13px] font-extrabold text-slate-800 leading-snug">{g.title}</span>
                <span className={`text-[11px] font-bold shrink-0 ${picked > 0 ? 'text-brand-700' : 'text-slate-400'}`}>
                  {picked}/{ids.length}
                </span>
                {isOpen ? <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />}
              </button>
              {isOpen && (
                <div className="px-3 pb-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => onChange(allOn ? value.filter((v) => !ids.includes(v)) : Array.from(new Set([...value, ...ids])))}
                    className="text-[11px] font-bold text-brand-700 underline"
                  >
                    {allOn ? 'Guruhdan hammasini olib tashlash' : '✓ Guruhdagi hammasini belgilash'}
                  </button>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {g.list.map((o) => {
                      const on = value.includes(o.id);
                      return (
                        <button key={o.id} type="button" onClick={() => toggle(o.id)} className={chip(on) + ' flex items-center gap-2'}>
                          <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-brand-600 border-brand-600' : 'border-slate-300'}`}>
                            {on && <Check className="w-3 h-3 text-white" />}
                          </span>
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {groups.length === 0 && <p className="text-xs text-slate-500">Topilmadi — pastda o‘zingiz qo‘shing.</p>}
      </div>
      <div className="border-t border-slate-100 pt-3 space-y-1.5">
        <p className="text-xs font-bold text-slate-700">Ro‘yxatda yo‘qmi? O‘zingiz qo‘shing</p>
        <div className="flex gap-2">
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustom();
              }
            }}
            maxLength={60}
            placeholder="Masalan: Sanoat muzlatgichlari"
            className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:bg-white"
          />
          <button type="button" onClick={addCustom} className="px-3 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1">
            <Plus className="w-4 h-4" /> Qo‘shish
          </button>
        </div>
        {customs.length > 0 && <p className="text-[11px] text-slate-500">O‘zingiz qo‘shgan: {customs.map(specialtyLabel).join(', ')}</p>}
      </div>
    </div>
  );
}

export const SELLER_TERMS: string[] = [
  'Men taqdim etgan barcha ma’lumotlar (nom, telefon, hudud) to‘g‘ri va haqiqiy.',
  'Takliflarimda narx, mahsulot holati, kafolat va yetkazib berish shartlari to‘g‘ri ko‘rsatiladi; yolg‘on yoki chalg‘ituvchi ma’lumot tarqatmayman.',
  'Xaridorni aldash, oldindan to‘lov undirib mahsulot bermaslik va boshqa firibgarlik harakatlarini qilmayman.',
  'Xaridor bilan tuzilgan har qanday kelishuv, mahsulot sifati, kafolat va yetkazib berish uchun javobgarlik to‘liq o‘zimda; platforma ma’muriyati faqat xaridor va sotuvchini bog‘lovchi vositachi hisoblanadi va javobgar emas.',
  'Xaridorlarning telefon raqami va shaxsiy ma’lumotlarini faqat shu xarid bo‘yicha bog‘lanish uchun ishlataman, uchinchi shaxslarga bermayman.',
  'Qoidalar buzilganda ma’muriyat akkauntimni ogohlantirishsiz bloklash huquqiga ega.',
];
