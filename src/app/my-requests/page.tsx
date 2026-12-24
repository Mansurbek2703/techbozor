'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight, ClipboardList, Clock, MapPin, RefreshCw } from 'lucide-react';
import { getTelegramInitData, telegramHeaders } from '@/lib/seller-client';

interface MyRequest {
  id: string;
  productTitle: string;
  currentPrice: string | null;
  currentStore: string | null;
  budget: number;
  region: string;
  district: string;
  status: 'active' | 'accepted' | 'closed' | 'expired' | 'fulfilled';
  createdAt: string;
  expiresAt: string;
  dealConfirmed: boolean;
  offersCount: number;
  bestPrice: number | null;
}

const som = (n: number) => `${(Number(n) || 0).toLocaleString('ru-RU')} so‘m`;

function statusBadge(r: MyRequest): { label: string; cls: string } {
  if (r.status === 'active') return { label: 'Faol', cls: 'bg-brand-50 text-brand-700 border-brand-200' };
  if (r.status === 'accepted') return { label: 'Taklif tanlangan', cls: 'bg-yellow-100 text-yellow-800 border-yellow-300' };
  if (r.status === 'fulfilled') {
    return r.dealConfirmed
      ? { label: 'Savdo yakunlangan', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' }
      : { label: 'Taklif kelgan', cls: 'bg-brand-50 text-brand-700 border-brand-200' };
  }
  if (r.status === 'closed') return { label: 'Yopilgan', cls: 'bg-stone-100 text-stone-600 border-stone-200' };
  return { label: 'Muddati tugagan', cls: 'bg-red-50 text-red-700 border-red-200' };
}

function timeLeft(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h} soat ${m} daqiqa qoldi` : `${m} daqiqa qoldi`;
}

/** Xaridor kabineti: «So'rovlarim» — yuborilgan talablar, ularning holati va kelgan takliflar soni */
export default function MyRequestsPage() {
  const [state, setState] = useState<'loading' | 'ready' | 'no_telegram' | 'error'>('loading');
  const [items, setItems] = useState<MyRequest[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    // Telegram skripti hali yuklanayotgan bo'lishi mumkin — imzoni qisqa muddat kutamiz
    for (let i = 0; i < 6 && !getTelegramInitData(); i++) await new Promise((r) => setTimeout(r, 150));
    if (!getTelegramInitData()) {
      setState('no_telegram');
      return;
    }
    try {
      (window as any).Telegram?.WebApp?.ready?.();
      (window as any).Telegram?.WebApp?.expand?.();
      const res = await fetch('/api/requests?mine=1', { headers: telegramHeaders(), cache: 'no-store' });
      const data = await res.json();
      if (res.status === 401) {
        setState('no_telegram');
        return;
      }
      if (!data.success) throw new Error(data.error || 'xato');
      setItems(data.data);
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const open = items.filter((r) => r.status === 'active' || r.status === 'accepted' || (r.status === 'fulfilled' && !r.dealConfirmed));
  const past = items.filter((r) => !open.includes(r));

  return (
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-stone-600 hover:text-brand-600 transition">
          <ArrowLeft className="w-4 h-4" />
          <span>Bosh sahifa</span>
        </Link>
        {state === 'ready' && (
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-700 bg-white border border-stone-200 px-3.5 py-1.5 rounded-xl shadow-sm hover:bg-stone-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        )}
      </div>

      <div>
        <h1 className="text-2xl font-black text-stone-900 flex items-center gap-2">
          <ClipboardList className="w-6 h-6 text-brand-600" />
          So‘rovlarim
        </h1>
        <p className="text-sm text-stone-500 mt-1">Siz yuborgan «arzonroq olish» talablari va ularga kelgan takliflar.</p>
      </div>

      {state === 'loading' && (
        <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center">
          <div className="w-8 h-8 border-4 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-stone-500 mt-3">Yuklanmoqda…</p>
        </div>
      )}

      {state === 'no_telegram' && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 text-center space-y-3">
          <p className="font-bold text-stone-900">So‘rovlaringiz Telegram akkauntingizga bog‘langan</p>
          <p className="text-sm text-stone-500">Ularni ko‘rish uchun ilovani @arzonoling_bot orqali oching.</p>
          <a href="https://t.me/arzonoling_bot" className="inline-block px-5 py-3 rounded-xl bg-[#2AABEE] text-white font-bold text-sm">
            @arzonoling_bot ni ochish
          </a>
        </div>
      )}

      {state === 'error' && (
        <div className="bg-white rounded-3xl border border-red-200 p-6 text-center space-y-3">
          <p className="font-bold text-stone-900">So‘rovlarni yuklab bo‘lmadi</p>
          <p className="text-sm text-stone-500">Internet aloqasini tekshirib, qayta urinib ko‘ring.</p>
          <button type="button" onClick={refresh} className="px-5 py-3 rounded-xl bg-brand-600 text-white font-bold text-sm">
            Qayta urinish
          </button>
        </div>
      )}

      {state === 'ready' && items.length === 0 && (
        <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-3">
          <ClipboardList className="w-9 h-9 text-stone-300 mx-auto" />
          <p className="font-bold text-stone-900">Hali so‘rov yubormagansiz</p>
          <p className="text-sm text-stone-500">
            Mahsulotni qidiring va yonidagi «Yanada arzonroq olish» tugmasini bosing — sotuvchilar sizga arzonroq narx taklif qiladi.
          </p>
          <Link href="/" className="inline-block px-5 py-3 rounded-xl bg-brand-600 text-white font-bold text-sm">
            Mahsulot qidirish
          </Link>
        </div>
      )}

      {state === 'ready' && open.length > 0 && <Section title="Ochiq so‘rovlar" items={open} />}
      {state === 'ready' && past.length > 0 && <Section title="Avvalgi so‘rovlar" items={past} muted />}
    </div>
  );
}

function Section({ title, items, muted }: { title: string; items: MyRequest[]; muted?: boolean }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-xs font-extrabold uppercase tracking-wide text-stone-500">
        {title} ({items.length})
      </h2>
      {items.map((r) => {
        const badge = statusBadge(r);
        const left = r.status === 'active' ? timeLeft(r.expiresAt) : '';
        const storePrice = r.currentPrice || (r.budget > 0 ? som(r.budget) : '');
        return (
          <Link
            key={r.id}
            href={`/request/${r.id}`}
            className={`block bg-white rounded-2xl border p-4 shadow-sm transition hover:border-brand-300 ${muted ? 'border-stone-200 opacity-90' : 'border-brand-100'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-extrabold text-sm text-stone-900 leading-snug line-clamp-2">{r.productTitle}</p>
                <p className="text-[11px] text-stone-400 mt-0.5">
                  {r.id} · {new Date(r.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              <span className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold border ${badge.cls}`}>{badge.label}</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2.5 text-xs text-stone-600">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-brand-600" />
                {r.region}
                {r.district ? `, ${r.district}` : ''}
              </span>
              {left && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-stone-400" />
                  {left}
                </span>
              )}
              {storePrice && <span>Do‘konda: {storePrice}</span>}
            </div>

            <div className="flex items-center justify-between gap-3 mt-3 pt-3 border-t border-stone-100">
              {r.offersCount > 0 ? (
                <p className="text-sm font-bold text-stone-900">
                  {r.offersCount} ta taklif
                  {r.bestPrice ? <span className="text-brand-600"> · eng arzoni {som(r.bestPrice)}</span> : null}
                </p>
              ) : (
                <p className="text-sm text-stone-500">{r.status === 'active' ? 'Hozircha taklif yo‘q — kutilmoqda' : 'Taklif kelmagan'}</p>
              )}
              <span className="inline-flex items-center gap-0.5 text-xs font-bold text-brand-700 shrink-0">
                Ochish <ChevronRight className="w-4 h-4" />
              </span>
            </div>
          </Link>
        );
      })}
    </section>
  );
}
