'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X, SlidersHorizontal, Scale, ExternalLink, Zap, Loader2, ShieldCheck, Store, Phone, MapPin } from 'lucide-react';
import type { SerpProductItem } from '@/lib/serpapi';
import ProductImage from './ProductImage';
import { useSpecs, SpecRow } from './useSpecs';
import { productUrl } from './model-key';
import CheaperButton from './CheaperButton';
import Overlay from '../Overlay';
import { UZBEKISTAN_REGIONS } from '@/types';
import { REGION_DISTRICTS } from '@/lib/districts';
import { telegramHeaders } from '@/lib/seller-client';
import { fetchMyTelegramPhone, requestTelegramPhone, isInsideTelegram, requestLocation } from '@/lib/tg-client';

/** Sarlavha va pastdagi tugma doim ko'rinadi, faqat o'rtasi suriladi */
function Dialog({ icon, title, sub, onClose, width, footer, children }: {
  icon: React.ReactNode; title: string; sub?: string; onClose: () => void;
  /** Kompyuterdagi eng katta kengligi (Tailwind sinfi) */
  width: string; footer?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <Overlay onClose={onClose}>
      <div className={`app-panel app-panel-split ${width}`}>
        <div className="shrink-0 flex items-center gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b border-[#E7E9F2]">
          <div className="hidden min-[360px]:flex w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#4338CA] items-center justify-center shrink-0">{icon}</div>
          <div className="flex-1 min-w-0">
            <h3 className="font-extrabold text-lg leading-tight text-[#0F172A]">{title}</h3>
            {sub && <p className="text-sm text-[#64748B] line-clamp-2">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} className="w-11 h-11 -mr-2 rounded-xl text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F3FB] flex items-center justify-center shrink-0 cursor-pointer" aria-label="Yopish">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="app-panel-body px-4 sm:px-6 py-4 space-y-4">{children}</div>
        {footer && <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-[#E7E9F2] bg-white">{footer}</div>}
      </div>
    </Overlay>
  );
}

/** Do'kon nomi — bosilganda shu mahsulot sahifasiga o'tadi */
export function StoreLink({ item, className = '', children }: { item: SerpProductItem; className?: string; children?: React.ReactNode }) {
  const href = productUrl(item);
  if (!href || !/^https?:\/\//.test(href)) return <span className={className}>{children || item.source}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`${className} hover:underline inline-flex items-center gap-1`}
      title={`${item.source} saytida ochish`}
    >
      {children || item.source}
      <ExternalLink className="w-3 h-3 opacity-60" />
    </a>
  );
}

/* ---------------------------------------------------------------- TO'LIQ PARAMETRLAR */
export function SpecsModal({
  item,
  fallback,
  onClose,
  onCheaper,
}: {
  item: SerpProductItem;
  fallback: SpecRow[];
  onClose: () => void;
  onCheaper: (p: SerpProductItem) => void;
}) {
  const { data, loading, error, retry } = useSpecs(item.title, productUrl(item), item.category);
  const rows = data?.specs?.length ? data.specs : fallback;
  const sources = (data?.sources?.length ? data.sources : data?.source ? [{ url: data.source, official: data.sourceIsOfficial }] : []).filter((s) => URL.canParse(s.url));
  return (
    <Dialog
      icon={<SlidersHorizontal className="w-5 h-5" />}
      title="To‘liq parametrlar"
      sub={item.title}
      onClose={onClose}
      width="sm:max-w-2xl"
      footer={
        <div className="flex gap-2">
          <StoreLink item={item} className="flex-1 min-h-[48px] rounded-xl border border-[#DDE2FB] text-[#4338CA] text-sm font-bold justify-center" />
          <CheaperButton item={item} onClick={onCheaper} className="shrink-0 px-4 min-h-[48px] text-sm" />
        </div>
      }
    >
        {loading && (
          <p className="text-xs text-[#4338CA] font-bold flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> To‘liq parametrlar do‘kon va rasmiy sahifalardan yig‘ilmoqda. Bu bir-ikki daqiqa olishi mumkin.
          </p>
        )}
        {sources.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {sources.map((src) => (
              <a key={src.url} href={src.url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> {src.official ? 'Rasmiy sayt' : 'Manba'}: {new URL(src.url).hostname.replace(/^www\./, '')}
              </a>
            ))}
          </div>
        )}
        {!loading && error && (
          <div className="text-xs text-[#475569] bg-[#F7F8FC] border border-[#E7E9F2] rounded-xl p-3 space-y-2">
            <p>Bu modelning to‘liq parametrlari ochiq sahifalarda topilmadi. Quyida aniq ma’lum bo‘lganlari turibdi.</p>
            <button type="button" onClick={retry} className="font-bold text-[#4338CA] underline cursor-pointer">Qayta qidirish</button>
          </div>
        )}
        <div className="divide-y divide-[#EEF0F7] text-sm sm:text-base !mt-2">
          {rows.map((s, i) => (
            <div key={i} className="py-2.5 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4">
              <span className="text-[#64748B] font-medium break-words">{s.label}</span>
              <span className="font-semibold text-[#0F172A] text-right sm:text-left break-words">{s.value}</span>
            </div>
          ))}
        </div>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- MODELLARNI SOLISHTIRISH */
function CompareColumnSpecs({
  item,
  onLoaded,
  onFailed,
  onDone,
}: {
  item: SerpProductItem;
  onLoaded: (id: string, rows: SpecRow[]) => void;
  onFailed: (id: string) => void;
  onDone: (id: string) => void;
}) {
  const { data, loading, error } = useSpecs(item.title, productUrl(item), item.category);
  useEffect(() => {
    if (data?.specs?.length) onLoaded(item.id, data.specs);
    
    if (!loading && error) onFailed(item.id);
    else if (!loading && data) onDone(item.id);
  }, [data, loading, error, item.id, onLoaded, onFailed, onDone]);
  return null;
}

export function CompareModal({
  items,
  fallbackSpecs,
  onRemove,
  onClose,
  onCheaper,
}: {
  items: SerpProductItem[];
  fallbackSpecs: (p: SerpProductItem) => SpecRow[];
  onRemove: (p: SerpProductItem) => void;
  onClose: () => void;
  onCheaper: (p: SerpProductItem) => void;
}) {
  const [specMap, setSpecMap] = useState<Record<string, SpecRow[]>>({});
  const onLoaded = React.useCallback((id: string, rows: SpecRow[]) => setSpecMap((m) => (m[id] === rows ? m : { ...m, [id]: rows })), []);
  const rowsFor = (p: SerpProductItem) => specMap[p.id] || fallbackSpecs(p);
  const [failedIds, setFailedIds] = useState<Record<string, true>>({});
  const onFailed = React.useCallback((id: string) => setFailedIds((m) => (m[id] ? m : { ...m, [id]: true })), []);
  const [doneIds, setDoneIds] = useState<Record<string, true>>({});
  const onDone = React.useCallback((id: string) => setDoneIds((m) => (m[id] ? m : { ...m, [id]: true })), []);
  const loadingCount = items.filter((p) => !doneIds[p.id] && !failedIds[p.id]).length;
  const failedCount = items.filter((p) => failedIds[p.id]).length;

  // Barcha modellardagi parametr nomlari birlashmasi (tartib birinchi uchragani bo'yicha)
  const labels = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of items) for (const r of rowsFor(p)) {
      const k = r.label.trim().toLowerCase();
      if (!seen.has(k)) seen.set(k, r.label.trim());
    }
    return Array.from(seen.entries()).slice(0, 30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, specMap]);

  const prices = items.map((p) => p.priceNumber || Infinity);
  const minPrice = Math.min(...prices);

  return (
    <Dialog
      icon={<Scale className="w-5 h-5" />}
      title={`Modellarni solishtirish (${items.length} ta)`}
      sub="Narx va texnik xususiyatlar bo‘yicha"
      onClose={onClose}
      width="sm:max-w-5xl"
    >
      {items.map((p) => (
        <CompareColumnSpecs key={p.id} item={p} onLoaded={onLoaded} onFailed={onFailed} onDone={onDone} />
      ))}
        {loadingCount > 0 && (
          <p className="text-xs text-[#4338CA] font-bold flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> {loadingCount} ta model parametrlari olinmoqda…
          </p>
        )}
        {loadingCount === 0 && failedCount > 0 && (
          <p className="text-xs text-[#64748B]">
            {failedCount} ta model uchun to‘liq parametrlar topilmadi — ular uchun do‘kon bergan ma’lumot ko‘rsatilmoqda.
          </p>
        )}
        <div className="overflow-x-auto -mx-4 sm:mx-0">
          <table className="min-w-full text-sm border-separate border-spacing-0">
            <thead>
              <tr>
                <th className="sticky left-0 bg-white z-10 text-left p-2 w-32 min-w-[8rem]" />
                {items.map((p) => (
                  <th key={p.id} className="p-2 align-top min-w-[11rem] text-left">
                    <div className="h-24 rounded-xl bg-[#F8FAFC] border border-[#E7E9F2] flex items-center justify-center p-1.5 mb-2">
                      <ProductImage src={p.thumbnail} alts={p.images} alt={p.title} className="max-h-full max-w-full object-contain" />
                    </div>
                    <p className="font-bold text-[#0F172A] line-clamp-3 leading-snug">{p.title}</p>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="bg-[#F8FAFC]">
                <td className="sticky left-0 bg-[#F8FAFC] p-2 font-bold text-[#64748B]">Narx</td>
                {items.map((p) => (
                  <td key={p.id} className={`p-2 font-black ${p.priceNumber === minPrice ? 'text-emerald-700' : 'text-[#4338CA]'}`}>
                    {p.price} {p.priceNumber === minPrice && items.length > 1 ? '👑' : ''}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="sticky left-0 bg-white p-2 font-bold text-[#64748B]">Do‘kon</td>
                {items.map((p) => (
                  <td key={p.id} className="p-2">
                    <StoreLink item={p} className="font-bold text-[#0F172A]" />
                  </td>
                ))}
              </tr>
              {labels.map(([k, label], i) => {
                const values = items.map((p) => rowsFor(p).find((r) => r.label.trim().toLowerCase() === k)?.value || '—');
                const differs = new Set(values.filter((v) => v !== '—')).size > 1;
                return (
                  <tr key={k} className={i % 2 ? 'bg-[#F8FAFC]' : ''}>
                    <td className={`sticky left-0 p-2 text-[#64748B] ${i % 2 ? 'bg-[#F8FAFC]' : 'bg-white'}`}>{label}</td>
                    {values.map((v, j) => (
                      <td key={j} className={`p-2 ${differs ? 'font-bold text-[#0F172A]' : 'text-[#475569]'}`}>{v}</td>
                    ))}
                  </tr>
                );
              })}
              <tr>
                <td className="sticky left-0 bg-white p-2" />
                {items.map((p) => (
                  <td key={p.id} className="p-2 space-y-1.5">
                    <CheaperButton item={p} onClick={onCheaper} className="w-full py-2 text-xs" />
                    <button type="button" onClick={() => onRemove(p)} className="w-full py-1 text-xs text-red-600 font-bold hover:bg-red-50 rounded-lg">
                      Olib tashlash
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-[#94A3B8]">Farq qiladigan parametrlar qalin harf bilan ko‘rsatilgan.</p>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- BIR XIL MODEL — TURLI DO'KONLARDA */
export function SameModelModal({
  items,
  onClose,
  onCheaper,
}: {
  items: SerpProductItem[];
  onClose: () => void;
  onCheaper: (p: SerpProductItem) => void;
}) {
  const sorted = [...items].sort((a, b) => (a.priceNumber || Infinity) - (b.priceNumber || Infinity));
  const min = sorted[0]?.priceNumber || 0;
  return (
    <Dialog icon={<Store className="w-5 h-5" />} title={`Bu model ${new Set(items.map((i) => i.source)).size} ta do‘konda`} sub={sorted[0]?.title} onClose={onClose} width="sm:max-w-4xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {sorted.map((p, i) => (
            <div key={p.id} className={`rounded-2xl border p-3 space-y-2 ${i === 0 ? 'border-emerald-300 bg-emerald-50/50' : 'border-[#E7E9F2] bg-white'}`}>
              <div className="flex items-center justify-between gap-2">
                <StoreLink item={p} className="text-xs font-extrabold text-[#0F172A]" />
                {i === 0 && <span className="text-xs font-black text-emerald-800 bg-emerald-100 rounded px-1.5 py-0.5">👑 Eng arzon</span>}
              </div>
              <p className="text-xs text-[#475569] line-clamp-2 min-h-[30px]">{p.title}</p>
              <p className="text-lg font-black text-[#4338CA]">{p.price}</p>
              {i > 0 && min > 0 && p.priceNumber ? (
                <p className="text-xs text-red-600 font-bold">+{(p.priceNumber - min).toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m qimmatroq</p>
              ) : null}
              {p.installment && <p className="text-xs text-[#64748B]">💳 {p.installment}</p>}
              <CheaperButton item={p} onClick={onCheaper} className="w-full py-2 text-xs" />
            </div>
          ))}
        </div>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- YANADA ARZONROQ OLISH (SO'ROV) */
export function CheaperRequestModal({
  item,
  defaultRegion,
  defaultDistrict = '',
  onClose,
  onSuccess,
}: {
  item: SerpProductItem;
  defaultRegion: string;
  /** Foydalanuvchi profilida tanlangan tuman yoki shahar */
  defaultDistrict?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [region, setRegion] = useState((UZBEKISTAN_REGIONS as string[]).includes(defaultRegion) ? defaultRegion : '');
  const [district, setDistrict] = useState('');
  const [note, setNote] = useState('');
  const [address, setAddress] = useState('');
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoNote, setGeoNote] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inTg = isInsideTelegram();

  useEffect(() => {
    try {
      const saved = region === defaultRegion && defaultDistrict ? defaultDistrict : localStorage.getItem(`arzon_district_${region}`);
      setDistrict(saved && (REGION_DISTRICTS[region] || []).includes(saved) ? saved : '');
    } catch {}
  }, [region, defaultRegion, defaultDistrict]);

  useEffect(() => {
    if (inTg) fetchMyTelegramPhone().then(setPhone);
  }, [inTg]);

  const connectPhone = async () => {
    setPhoneBusy(true);
    setError(null);
    const p = await requestTelegramPhone();
    setPhoneBusy(false);
    if (p) setPhone(p);
    else setError('Raqam olinmadi. Telegram oynasida «Ulashish» tugmasini bosing.');
  };

  const pickLocation = async () => {
    setGeoBusy(true);
    setGeoNote(null);
    const loc = await requestLocation();
    setGeoBusy(false);
    if (loc) setGeo(loc);
    else setGeoNote('Joylashuv olinmadi. Manzilni quyiga yozib qoldirsangiz ham bo‘ladi.');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!region) return setError('Viloyatni tanlang');
    if (!district) return setError('Tuman yoki shaharni tanlang');
    if (!geo && address.trim().length < 5) return setError('Yetkazish joyini belgilang: joylashuvni yuboring yoki manzilni yozing');
    if (!phone) return setError('Telegram raqamingizni ulang');
    setSending(true);
    try {
      try { localStorage.setItem(`arzon_district_${region}`, district); } catch {}
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...telegramHeaders() },
        body: JSON.stringify({
          productTitle: item.title,
          currentPrice: item.price,
          currentStore: item.source,
          productUrl: productUrl(item),
          region,
          district,
          category: item.category || 'other',
          description: note.trim() ? `${item.title} — ${note.trim()}` : `${item.title} (${item.price}) uchun arzonroq taklif so‘rovi`,
          budget: item.priceNumber || 0,
          deliveryAddress: address.trim() || undefined,
          deliveryLat: geo?.lat,
          deliveryLng: geo?.lng,
        }),
      });
      const data = await res.json();
      if (data.success) {
        onSuccess(data.message || 'So‘rovingiz yuborildi!');
      } else {
        if (data.code === 'PHONE_REQUIRED') setPhone(null);
        setError(data.error || 'Xatolik yuz berdi');
      }
    } catch {
      setError('Server bilan bog‘lanishda xatolik');
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog
      icon={<Zap className="w-5 h-5 text-amber-500 fill-amber-500" />}
      title="Yanada arzonroq olish"
      sub="Sotuvchilar sizga bundan arzon narx taklif qiladi"
      onClose={onClose}
      width="sm:max-w-2xl"
      footer={inTg && (
        <div className="space-y-2">
          {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}
          <button type="submit" form="cheaper-form" disabled={sending} className="w-full h-[52px] rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white font-bold text-lg disabled:opacity-60 cursor-pointer">
            {sending ? 'Yuborilmoqda…' : 'So‘rov yuborish'}
          </button>
        </div>
      )}
    >
        <div className="p-3 rounded-2xl bg-[#F7F8FC] border border-[#E7E9F2]">
          <div className="text-base font-bold text-[#0F172A] line-clamp-3">{item.title}</div>
          <div className="text-sm text-[#64748B] mt-1 flex items-center gap-1 flex-wrap">
            <StoreLink item={item} className="font-bold text-[#4338CA]" /> · <span className="font-bold text-[#0F172A]">{item.price}</span>
          </div>
        </div>

        {!inTg ? (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900 space-y-2">
            <p className="font-bold">So‘rov faqat Telegram orqali yuboriladi</p>
            <p>Telefon raqamingiz Telegram akkauntingizdan avtomatik olinadi. Ilovani @arzonoling_bot orqali oching.</p>
            <a href="https://t.me/arzonoling_bot" className="inline-block px-3 py-2 rounded-xl bg-[#2AABEE] text-white font-bold">@arzonoling_bot ni ochish</a>
          </div>
        ) : (
          <form id="cheaper-form" onSubmit={submit} className="space-y-4">
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-sm font-bold text-[#334155] block">Viloyat</span>
                <select value={region} onChange={(e) => setRegion(e.target.value)} className="w-full px-3 h-[52px] rounded-2xl bg-white border border-[#CDD3EA] text-base font-semibold">
                  <option value="">Tanlang</option>
                  {(UZBEKISTAN_REGIONS as string[]).map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-sm font-bold text-[#334155] block">Tuman yoki shahar</span>
                <select value={district} onChange={(e) => setDistrict(e.target.value)} disabled={!region} className="w-full px-3 h-[52px] rounded-2xl bg-white border border-[#CDD3EA] text-base font-semibold disabled:opacity-50">
                  <option value="">Tanlang</option>
                  {(REGION_DISTRICTS[region] || []).map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1">
              <span className="text-sm font-bold text-[#334155] flex items-center gap-1"><Phone className="w-4 h-4" /> Telefon raqamingiz</span>
              {phone ? (
                <div className="px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-black text-emerald-800">✅ {phone}</div>
              ) : (
                <button type="button" onClick={connectPhone} disabled={phoneBusy} className="w-full h-[52px] rounded-2xl bg-[#1E8FCC] text-white text-base font-bold flex items-center justify-center gap-2">
                  {phoneBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Phone className="w-4 h-4" />} Telegram raqamimni ulash
                </button>
              )}
              <p className="text-xs text-[#64748B]">Raqam faqat siz ishlayotgan Telegram akkauntdan olinadi va dastlab sotuvchilarga ko‘rinmaydi.</p>
            </div>

            <div className="space-y-1.5">
              <span className="text-sm font-bold text-[#334155] flex items-center gap-1"><MapPin className="w-4 h-4" /> Yetkazish joyi</span>
              {geo ? (
                <div className="px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-base font-bold text-emerald-800 flex items-center justify-between gap-2">
                  <span>✅ Joylashuv belgilandi</span>
                  <button type="button" onClick={() => setGeo(null)} className="text-sm underline text-emerald-700">O‘chirish</button>
                </div>
              ) : (
                <button type="button" onClick={pickLocation} disabled={geoBusy} className="w-full h-[52px] rounded-2xl bg-white border border-[#C7CEFA] text-[#4338CA] text-base font-bold flex items-center justify-center gap-2 disabled:opacity-60">
                  {geoBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />} Joylashuvimni yuborish
                </button>
              )}
              {geoNote && <p className="text-xs text-amber-700">{geoNote}</p>}
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                maxLength={200}
                placeholder={geo ? 'Manzil (ixtiyoriy): mahalla, ko‘cha, uy' : 'Yoki manzilni yozing: mahalla, ko‘cha, uy'}
                className="w-full px-4 h-[52px] rounded-2xl bg-white border border-[#CDD3EA] text-base placeholder:text-[#7C879C]"
              />
              <p className="text-xs text-[#64748B]">Manzil faqat siz taklifini qabul qilgan sotuvchiga ko‘rsatiladi.</p>
            </div>

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              placeholder="Qo‘shimcha istak (ixtiyoriy): rangi, yetkazish muddati…"
              className="w-full px-4 h-[52px] rounded-2xl bg-white border border-[#CDD3EA] text-base placeholder:text-[#7C879C]"
            />

            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-sm font-bold text-amber-900">
              So‘rov 14 soat ochiq turadi. Takliflar kelganda Telegram bot xabar beradi.
            </div>
          </form>
        )}
    </Dialog>
  );
}
