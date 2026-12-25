/**
 * Markaziy konfiguratsiya: barcha sirlar va sozlamalar FAQAT muhit o'zgaruvchilaridan (.env) o'qiladi.
 * Kod ichida hech qanday token/ID fallback yo'q. Qiymatlar chaqiruv vaqtida (lazy) o'qiladi,
 * shuning uchun `next build` sirlarsiz ham ishlaydi, lekin ish vaqtida yo'q bo'lsa aniq xato beradi.
 */

import crypto from 'crypto';

export class ConfigError extends Error {
  constructor(name: string) {
    super(`${name} .env faylida sozlanmagan`);
    this.name = 'ConfigError';
  }
}

function read(name: string): string {
  return (process.env[name] || '').trim().replace(/^["']|["']$/g, '');
}

export function getBotToken(): string {
  const token = read('TELEGRAM_BOT_TOKEN');
  if (!token) throw new ConfigError('TELEGRAM_BOT_TOKEN');
  return token;
}

export function hasBotToken(): boolean {
  return read('TELEGRAM_BOT_TOKEN').length > 0;
}

export function getAdminTelegramIds(): string[] {
  const raw = read('ADMIN_TELEGRAM_IDS') || read('ADMIN_TELEGRAM_ID');
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^\d+$/.test(s))
    )
  );
}

export function isAdminTelegramId(id: string | number | undefined | null): boolean {
  if (id === undefined || id === null) return false;
  return getAdminTelegramIds().includes(String(id));
}

export function getAppUrl(): string {
  return (read('NEXT_PUBLIC_APP_URL') || 'https://savdo.mcode.uz').replace(/\/+$/, '');
}

/** Bot foydalanuvchi nomi (@ belgisisiz) — t.me havolalari uchun */
export function getBotUsername(): string {
  return (read('TELEGRAM_BOT_USERNAME') || 'arzonoling_bot').replace(/^@/, '');
}

export function telegramApiUrl(method: string): string {
  // TELEGRAM_API_BASE — faqat test/lokal muhit uchun (soxta Telegram server)
  const base = (read('TELEGRAM_API_BASE') || 'https://api.telegram.org').replace(/\/+$/, '');
  return `${base}/bot${getBotToken()}/${method}`;
}

/** Telegram HTML parse_mode uchun foydalanuvchi matnini xavfsizlash */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Telegram xabar yuborish; token yo'q yoki tarmoq xatosi bo'lsa false qaytaradi (throw qilmaydi) */
export async function sendTelegramMessage(
  chatId: string | number,
  text: string,
  extra: Record<string, unknown> = {}
): Promise<boolean> {
  if (!hasBotToken()) {
    console.error('[telegram] TELEGRAM_BOT_TOKEN sozlanmagan, xabar yuborilmadi');
    return false;
  }
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(telegramApiUrl('sendMessage'), {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', ...extra }),
    });
    clearTimeout(tid);
    const data = await res.json().catch(() => null);
    if (!data?.ok) {
      console.warn('[telegram] sendMessage rad etildi:', data?.description || res.status);
    }
    return Boolean(data?.ok);
  } catch (err: any) {
    console.warn('[telegram] sendMessage xatosi:', err?.message || err);
    return false;
  }
}

/**
 * Ichki (server ichidagi) chaqiruvlar kaliti: bot va skriptlar ham shu bot tokenidan bir xil kalitni hisoblaydi.
 * Kalit hech qayerga yozilmaydi; tashqaridan kelgan so'rov bot tokenini bilmasdan uni topa olmaydi.
 */
export function internalKey(): string {
  return crypto.createHmac('sha256', 'arzon-oling-cron-v1').update(getBotToken()).digest('hex');
}

export function hasInternalKey(request: Request): boolean {
  const given = request.headers.get('x-cron-key') || '';
  if (!hasBotToken() || given.length !== 64) return false;
  const a = Buffer.from(given, 'hex');
  const b = Buffer.from(internalKey(), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
