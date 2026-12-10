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
