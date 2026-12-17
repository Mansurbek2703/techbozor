'use client';

import { useEffect, useState } from 'react';
import { Seller } from '@/types';

/** Brauzer tomoni: sotuvchi sessiyasi (server imzolagan token + sotuvchi ma'lumoti) */
const KEY = 'iq_seller_session_v2';

export interface SellerSession {
  seller: Seller;
  token: string;
}

export function getTelegramInitData(): string {
  if (typeof window === 'undefined') return '';
  return (window as any).Telegram?.WebApp?.initData || '';
}

/** Mini App ichida bo'lsa imzolangan initData sarlavhasi (server tgId ni shundan oladi) */
export function telegramHeaders(): Record<string, string> {
  const initData = getTelegramInitData();
  return initData ? { 'x-telegram-init-data': initData } : {};
}

export function loadSellerSession(): SellerSession | null {
  try {
    localStorage.removeItem('techbozor_seller'); // eski, tokensiz format
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return s?.token && s?.seller?.id ? s : null;
  } catch {
    return null;
  }
}

export function saveSellerSession(s: SellerSession) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
}

export function clearSellerSession() {
  try { localStorage.removeItem(KEY); localStorage.removeItem('techbozor_seller'); } catch {}
}

/** Telegram Mini App ichida imzolangan initData orqali avtomatik kirish */
export async function telegramSellerLogin(): Promise<SellerSession | null> {
  const initData = getTelegramInitData();
  if (!initData) return null;
  try {
    const res = await fetch('/api/seller/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'telegram_login', initData }),
    });
    const data = await res.json();
    if (data.success && data.token) {
      const s = { seller: data.data, token: data.token };
      saveSellerSession(s);
      return s;
    }
  } catch {}
  return null;
}

/** Sotuvchi tokeni bilan so'rov; 401 bo'lsa sessiya tozalanadi */
export async function sellerFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const s = loadSellerSession();
  const res = await fetch(url, {
    ...init,
    // Mini App ichida Telegram imzosi ham yuboriladi: server sotuvchi o'z akkauntidan ishlayotganini shundan biladi
    headers: { 'Content-Type': 'application/json', ...telegramHeaders(), ...(init.headers || {}), ...(s ? { 'x-seller-token': s.token } : {}) },
  });
  if (res.status === 401) clearSellerSession();
  return res;
}

/** Toifalar admin paneldan boshqariladi (/api/categories); yuklanguncha zaxira ro'yxat ko'rsatiladi */
export function useCategoryOptions(fallback: Array<{ id: string; name: string }>): Array<{ id: string; name: string }> {
  const [options, setOptions] = useState(fallback);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/categories')
      .then((r) => r.json())
      .then((j) => {
        if (cancelled || !j?.success || !Array.isArray(j.data) || j.data.length === 0) return;
        const list = j.data.map((c: any) => ({ id: String(c.id), name: String(c.name) }));
        if (!list.some((c: any) => c.id === 'other')) list.push({ id: 'other', name: 'Boshqa barcha turdagi tovarlar (erkin)' });
        setOptions(list);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return options;
}
