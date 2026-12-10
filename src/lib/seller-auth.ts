import crypto from 'crypto';
import { getBotToken } from './config';
import { verifyTelegramUserInitData, verifyAdminRequest } from './admin-auth';
import { getSellerById } from './storage';
import { Seller } from '@/types';

/**
 * Sotuvchi sessiyasi: server imzolagan token `sellerId.expMs.hmac`.
 * Token faqat (a) Telegram initData imzosi tekshirilgandan yoki (b) to'g'ri login/parol kiritilgandan keyin beriladi.
 * Har so'rovda sotuvchi bazadan qayta o'qiladi — bloklangan sotuvchining tokeni darhol ishlamay qoladi.
 */
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

function secret(): Buffer {
  const explicit = (process.env.SELLER_SESSION_SECRET || '').trim();
  if (explicit) return Buffer.from(explicit);
  return crypto.createHmac('sha256', 'iqtisodchi-seller-session-v1').update(getBotToken()).digest();
}

export function signSellerToken(sellerId: string, now = Date.now()): string {
  const payload = `${sellerId}.${now + TTL_MS}`;
  const sig = crypto.createHmac('sha256', secret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function parseSellerToken(token: string, now = Date.now()): string | null {
  const m = /^(SEL-[A-Za-z0-9-]+)\.(\d+)\.([0-9a-f]{64})$/.exec(token || '');
  if (!m) return null;
  const [, sellerId, exp, sig] = m;
  if (Number(exp) < now) return null;
  const expected = crypto.createHmac('sha256', secret()).update(`${sellerId}.${exp}`).digest();
  const given = Buffer.from(sig, 'hex');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  return sellerId;
}

export interface SellerAuth {
  ok: boolean;
  seller?: Seller;
  status: number;
  error?: string;
}

export async function verifySellerRequest(request: Request): Promise<SellerAuth> {
  const sellerId = parseSellerToken(request.headers.get('x-seller-token') || '');
  if (!sellerId) return { ok: false, status: 401, error: 'Sotuvchi sessiyasi topilmadi yoki muddati tugagan. Qayta kiring.' };
  const seller = await getSellerById(sellerId);
  if (!seller) return { ok: false, status: 401, error: 'Sotuvchi topilmadi' };
  if (seller.isBlocked) return { ok: false, status: 403, error: 'Akkauntingiz administrator tomonidan bloklangan' };
  return { ok: true, seller, status: 200 };
}

/** Mini App foydalanuvchisi: faqat imzosi tekshirilgan initData dan */
export function getTelegramUserFromRequest(request: Request): { userId: string; username: string; firstName: string } | null {
  const initData = request.headers.get('x-telegram-init-data') || '';
  if (!initData) return null;
  const r = verifyTelegramUserInitData(initData);
  return r.ok && r.userId ? { userId: r.userId, username: r.username || '', firstName: r.firstName || '' } : null;
}

export function isAdmin(request: Request): boolean {
  const hasAdminCreds = request.headers.get('x-admin-token') || request.headers.get('x-telegram-init-data');
  return Boolean(hasAdminCreds) && verifyAdminRequest(request).ok;
}

/** Taklif tasdiqlash kodi bazada ochiq saqlanmaydi: sotuvchi + talab + kod bo'yicha HMAC */
export function offerCodeHash(sellerId: string, requestId: string, code: string): string {
  return crypto.createHmac('sha256', secret()).update(`offer:${sellerId}:${requestId}:${code}`).digest('hex');
}
