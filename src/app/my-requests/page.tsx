'use client';

import AdviserButton from '@/components/AdviserButton';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, ClipboardList, Clock, MapPin, RefreshCw } from 'lucide-react';
import { BackButton } from '@/components/BackNavigation';
import { CountdownText, clockOffset } from '@/components/Countdown';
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

/** Xaridor kabineti: «So'rovlarim» — yuborilgan so'rovlar, ularning holati va kelgan takliflar soni */
export default function MyRequestsPage() {
  const [state, setState] = useState<'loading' | 'ready' | 'no_telegram' | 'error'>('loading');
  const [items, setItems] = useState<MyRequest[]>([]);
  const [clock, setClock] = useState(0);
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
      setClock(clockOffset(data.serverTime));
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
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-5 adviser-space">
      <AdviserButton />
      <div className="flex items-center justify-between gap-3">
        <BackButton />
        {state === 'ready' && (
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 min-h-[44px] text-sm font-bold text-stone-700 bg-white border border-stone-200 px-4 rounded-xl"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        )}
      </div>

      <div>
        <h1 className="text-2xl font-black text-stone-900 flex items-center gap-2">
          <ClipboardList className="w-6 h-6 text-brand-600" />
          So‘rovlarim
        </h1>
        <p className="text-sm text-stone-500 mt-1">Yuborgan so‘rovlaringiz va ularga kelgan takliflar.</p>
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
          <p className="text-base text-stone-600">Ularni ko‘rish uchun ilovani @arzonoling_bot orqali oching.</p>
          <a href="https://t.me/arzonoling_bot" className="inline-block px-5 py-3 rounded-xl bg-[#2AABEE] text-white font-bold text-base">
            @arzonoling_bot ni ochish
          </a>
        </div>
      )}

      {state === 'error' && (
        <div className="bg-white rounded-3xl border border-red-200 p-6 text-center space-y-3">
          <p className="font-bold text-stone-900">So‘rovlarni yuklab bo‘lmadi</p>
          <p className="text-base text-stone-600">Internet aloqasini tekshirib, qayta urinib ko‘ring.</p>
          <button type="button" onClick={refresh} className="px-5 py-3 rounded-xl bg-brand-600 text-white font-bold text-base">
            Qayta urinish
          </button>
        </div>
      )}

      {state === 'ready' && items.length === 0 && (
        <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center space-y-3">
          <ClipboardList className="w-9 h-9 text-stone-300 mx-auto" />
          <p className="font-bold text-stone-900">Hali so‘rov yubormagansiz</p>
          <p className="text-base text-stone-600">
            Mahsulotni qidiring va yonidagi «Yanada arzonroq olish» tugmasini bosing — sotuvchilar sizga arzonroq narx taklif qiladi.
          </p>
          <Link href="/" className="inline-block px-5 py-3 rounded-xl bg-brand-600 text-white font-bold text-base">
            Mahsulot qidirish
          </Link>
        </div>
      )}

      {state === 'ready' && open.length > 0 && <Section title="Ochiq so‘rovlar" items={open} clock={clock} onExpire={load} />}
      {state === 'ready' && past.length > 0 && <Section title="Avvalgi so‘rovlar" items={past} clock={clock} onExpire={load} muted />}
    </div>
  );
}

function Section({ title, items, muted, clock, onExpire }: { title: string; items: MyRequest[]; muted?: boolean; clock: number; onExpire: () => void }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-base font-bold text-stone-700">
        {title} ({items.length})
      </h2>
      {items.map((r) => {
        const badge = statusBadge(r);
        const storePrice = r.currentPrice || (r.budget > 0 ? som(r.budget) : '');
        return (
          <Link
            key={r.id}
            href={`/request/${r.id}`}
            className={`block bg-white rounded-3xl border p-5 transition hover:border-brand-300 ${muted ? 'border-stone-200 opacity-90' : 'border-brand-100'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-extrabold text-lg text-stone-900 leading-snug line-clamp-3">{r.productTitle}</p>
                <p className="text-sm text-stone-500 mt-1">
                  {r.id} · {new Date(r.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              <span className={`shrink-0 px-2.5 py-1 rounded-full text-sm font-bold border ${badge.cls}`}>{badge.label}</span>
            </div>

            {r.status === 'active' && (
              <p className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand-50 text-brand-800 px-3 py-2 text-base">
                <Clock className="w-5 h-5" />
                <span>Qolgan vaqt <b className="font-extrabold"><CountdownText expiresAt={r.expiresAt} offset={clock} onEnd={onExpire} /></b></span>
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-base text-stone-600">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-4 h-4 text-brand-600" />
                {r.region}
                {r.district ? `, ${r.district}` : ''}
              </span>
              {storePrice && <span>Do‘konda: {storePrice}</span>}
            </div>

            <div className="flex items-center justify-between gap-3 mt-3 pt-3 border-t border-stone-100">
              {r.offersCount > 0 ? (
                <p className="text-lg font-bold text-stone-900">
                  {r.offersCount} ta taklif
                  {r.bestPrice ? <span className="block text-base text-emerald-700">eng arzoni {som(r.bestPrice)}</span> : null}
                </p>
              ) : (
                <p className="text-base text-stone-600">{r.status === 'active' ? 'Hozircha taklif yo‘q' : 'Taklif kelmagan'}</p>
              )}
              <span className="inline-flex items-center gap-0.5 text-base font-bold text-brand-700 shrink-0">
                Ochish <ChevronRight className="w-4 h-4" />
              </span>
            </div>
          </Link>
        );
      })}
    </section>
  );
}
