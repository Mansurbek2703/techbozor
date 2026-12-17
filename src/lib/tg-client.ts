'use client';

import { getTelegramInitData, telegramHeaders } from './seller-client';

/** Foydalanuvchining serverda saqlangan (Telegram'dan tasdiqlangan) raqami */
export async function fetchMyTelegramPhone(): Promise<string | null> {
  if (!getTelegramInitData()) return null;
  try {
    const r = await fetch('/api/user/contact', { headers: telegramHeaders() });
    const j = await r.json();
    return j?.phone || null;
  } catch {
    return null;
  }
}

/**
 * Telefon raqamini FAQAT joriy Telegram akkauntdan oladi: Telegram.WebApp.requestContact().
 * Imzolangan javob serverda tekshiriladi; qo'lda raqam yozish imkoni yo'q.
 * Zaxira: kontakt botga ham yuboriladi va bot uni saqlaydi — shuning uchun bir necha marta qayta so'raymiz.
 */
export function requestTelegramPhone(): Promise<string | null> {
  return new Promise((resolve) => {
    const wa = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
    if (!wa || !getTelegramInitData() || typeof wa.requestContact !== 'function') {
      resolve(null);
      return;
    }
    const pollBotCopy = async () => {
      for (let i = 0; i < 6; i++) {
        const p = await fetchMyTelegramPhone();
        if (p) return p;
        await new Promise((r) => setTimeout(r, 1000));
      }
      return null;
    };
    try {
      wa.requestContact(async (shared: boolean, res: any) => {
        if (!shared) {
          resolve(null);
          return;
        }
        const signed = res?.response;
        if (signed) {
          try {
            const r = await fetch('/api/user/contact', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...telegramHeaders() },
              body: JSON.stringify({ contactResponse: signed }),
            });
            const j = await r.json();
            if (j?.phone) {
              resolve(j.phone);
              return;
            }
          } catch {}
        }
        resolve(await pollBotCopy());
      });
    } catch {
      resolve(null);
    }
  });
}

export function isInsideTelegram(): boolean {
  return Boolean(getTelegramInitData());
}

/**
 * Tasdiqlash oynasi: Mini App ichida Telegram'ning o'z oynasi (ilovadan chiqish shart emas), brauzerda oddiy confirm.
 */
export function confirmDialog(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const wa = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
    if (wa && getTelegramInitData() && typeof wa.showConfirm === 'function') {
      try {
        wa.showConfirm(message, (ok: boolean) => resolve(Boolean(ok)));
        return;
      } catch {
        /* eski mijoz — pastdagi oddiy oynaga o'tamiz */
      }
    }
    resolve(typeof window !== 'undefined' ? window.confirm(message) : false);
  });
}

/**
 * Yetkazib berish joyi: Telegram LocationManager (Bot API 8.0+) orqali, bo'lmasa brauzer geolokatsiyasi.
 * Ruxsat berilmasa null qaytadi — foydalanuvchi manzilni matn bilan yozadi.
 */
export function requestLocation(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: { lat: number; lng: number } | null) => { if (!done) { done = true; resolve(v); } };
    setTimeout(() => finish(null), 15000);
    const browser = () => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) return finish(null);
      navigator.geolocation.getCurrentPosition(
        (p) => finish({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => finish(null),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
      );
    };
    const wa = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
    const lm = wa?.LocationManager;
    if (!lm || !getTelegramInitData() || typeof lm.getLocation !== 'function') return browser();
    const ask = () => {
      if (!lm.isLocationAvailable) return browser();
      try {
        lm.getLocation((loc: any) => {
          if (loc && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude)) finish({ lat: loc.latitude, lng: loc.longitude });
          else browser();
        });
      } catch {
        browser();
      }
    };
    try {
      if (lm.isInited) ask();
      else lm.init(ask);
    } catch {
      browser();
    }
  });
}
