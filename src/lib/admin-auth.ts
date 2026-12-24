import crypto from 'crypto';

import { getBotToken, isAdminTelegramId, getAppUrl, getBotUsername } from './config';

/** initData imzosi shu muddatdan eski bo'lsa rad etiladi (replay himoyasi) */
const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60;

export interface AdminAuthResult {
  ok: boolean;
  adminId?: string;
  firstName?: string;
  username?: string;
  error?: string;
}

/** Bot ham xuddi shu formatda imzolaydi: `adminId.expMs.hmac` (telegram_bot.js -> makeAdminWebAppUrl) */
const ADMIN_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function signAdminToken(adminId: string | number, now = Date.now()): string {
  const payload = `${adminId}.${now + ADMIN_TOKEN_TTL_MS}`;
  const sig = crypto.createHmac('sha256', getBotToken()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

/**
 * Admin xabarlaridagi «Admin panel» tugmasi.
 * Oddiy havola (url) Telegram ichki brauzerida ochiladi va unda Telegram imzosi bo'lmaydi — panel "Kirish taqiqlangan" deydi.
 * Shu sababli adminning shaxsiy chatiga Mini App (web_app) tugmasi yuboriladi; guruh/kanal kabi boshqa chatlarga
 * web_app tugmasi yuborib bo'lmaydi, ularga bot orqali ochadigan havola beriladi.
 */
export function adminPanelButton(chatId: string | number, opts: { requestId?: string; text?: string } = {}): Record<string, unknown> {
  const text = opts.text || '👑 Admin panelni ochish';
  if (isAdminTelegramId(String(chatId))) {
    const q = new URLSearchParams({ tgAuth: signAdminToken(chatId) });
    if (opts.requestId) q.set('req', opts.requestId);
    return { text, web_app: { url: `${getAppUrl()}/admin?${q.toString()}` } };
  }
  return { text, url: `https://t.me/${getBotUsername()}?start=admin` };
}

export function verifySignedAdminToken(token: string): AdminAuthResult {
  if (!token || typeof token !== 'string') {
    return { ok: false, error: 'Admin token mavjud emas.' };
  }
  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return { ok: false, error: 'Admin token formati noto‘g‘ri.' };
    }
    const [adminId, expStr, sig] = parts;
    if (!isAdminTelegramId(adminId)) {
      return { ok: false, error: `Kirish taqiqlangan! Sizning ID (${adminId}) adminlar ro‘yxatida yo‘q.` };
    }
    const exp = Number(expStr);
    if (!exp || Date.now() > exp) {
      return { ok: false, error: 'Admin sessiyasi muddati tugagan. Botda /start bosing.' };
    }
    const expectedSig = crypto
      .createHmac('sha256', getBotToken())
      .update(`${adminId}.${expStr}`)
      .digest('hex');

    const sigBuf = Buffer.from(sig, 'hex');
    const expBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { ok: false, error: 'Admin token imzosi haqiqiy emas!' };
    }

    return {
      ok: true,
      adminId: String(adminId),
      firstName: 'Admin',
      username: '',
    };
  } catch {
    return { ok: false, error: 'Admin token tekshiruvida xatolik.' };
  }
}

export interface TelegramUserAuthResult {
  ok: boolean;
  userId?: string;
  firstName?: string;
  username?: string;
  error?: string;
}

/**
 * Telegram WebApp initData ni HMAC-SHA256 bilan tekshiradi (admin bo'lishi shart emas).
 * Sotuvchi va oddiy foydalanuvchi autentifikatsiyasi uchun ham ishlatiladi.
 */
export function verifyTelegramUserInitData(initData: string): TelegramUserAuthResult {
  if (!initData || typeof initData !== 'string') {
    return { ok: false, error: 'Telegram autentifikatsiyasi topilmadi. Faqat @arzonoling_bot orqali kiring.' };
  }

  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) {
      return { ok: false, error: 'Telegram imzosi (hash) mavjud emas.' };
    }

    const pairs: string[] = [];
    params.forEach((value, key) => {
      if (key !== 'hash') {
        pairs.push(`${key}=${value}`);
      }
    });
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(getBotToken()).digest();
    const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    const hashBuf = Buffer.from(hash, 'hex');
    const calcBuf = Buffer.from(calculatedHash, 'hex');
    if (hashBuf.length !== calcBuf.length || !crypto.timingSafeEqual(hashBuf, calcBuf)) {
      return { ok: false, error: 'Telegram imzosi haqiqiy emas!' };
    }

    const authDate = Number(params.get('auth_date') || 0);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!authDate || nowSec - authDate > INIT_DATA_MAX_AGE_SEC) {
      return { ok: false, error: 'Telegram sessiyasi muddati tugagan. Mini App ni qayta oching.' };
    }

    const userRaw = params.get('user');
    if (!userRaw) {
      return { ok: false, error: 'Telegram foydalanuvchi maʼlumoti topilmadi.' };
    }

    const user = JSON.parse(userRaw);
    const userId = String(user?.id || '');
    if (!/^\d+$/.test(userId)) {
      return { ok: false, error: 'Telegram foydalanuvchi ID si noto‘g‘ri.' };
    }

    return {
      ok: true,
      userId,
      firstName: [user.first_name, user.last_name].filter(Boolean).join(' '),
      username: user.username || '',
    };
  } catch (err: any) {
    return { ok: false, error: 'Telegram tekshiruvida xatolik: ' + (err?.message || '') };
  }
}

export function verifyTelegramWebAppInitData(initData: string): AdminAuthResult {
  const check = verifyTelegramUserInitData(initData);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  if (!isAdminTelegramId(check.userId)) {
    return { ok: false, error: `Kirish taqiqlangan! Sizning ID (${check.userId}) adminlar ro‘yxatida yo‘q.` };
  }
  return {
    ok: true,
    adminId: check.userId,
    firstName: check.firstName || 'Admin',
    username: check.username || '',
  };
}

/**
 * Admin tekshiruvi: Telegram initData YOKI bot imzolagan token. Ikkalasi ham kelgan bo'lsa bittasi yaroqli bo'lishi kifoya
 * (masalan, Mini App uzoq ochiq turib initData eskirgan, lekin tugmadagi token hali amal qiladi).
 */
export function verifyAdminCredentials(initData: string, adminToken: string): AdminAuthResult {
  if (!initData && !adminToken) {
    return { ok: false, error: 'Telegram autentifikatsiyasi topilmadi. Faqat @arzonoling_bot orqali kiring.' };
  }
  const byInit = initData ? verifyTelegramWebAppInitData(initData) : null;
  if (byInit?.ok) return byInit;
  const byToken = adminToken ? verifySignedAdminToken(adminToken) : null;
  if (byToken?.ok) return byToken;
  return (byInit || byToken)!;
}

export function verifyAdminRequest(request: Request): AdminAuthResult {
  return verifyAdminCredentials(request.headers.get('x-telegram-init-data') || '', request.headers.get('x-admin-token') || '');
}

/**
 * Telegram.WebApp.requestContact() javobidagi imzolangan `response` satrini tekshiradi
 * (initData bilan bir xil HMAC algoritmi). Raqam faqat shu foydalanuvchining O'Z Telegram raqami bo'lsa qabul qilinadi.
 */
export function verifyTelegramContactResponse(
  response: string,
  expectedUserId: string
): { ok: boolean; phone?: string; error?: string } {
  try {
    const params = new URLSearchParams(String(response || ''));
    const hash = params.get('hash');
    if (!hash) return { ok: false, error: 'Kontakt imzosi yo‘q' };
    const pairs: string[] = [];
    params.forEach((value, key) => {
      if (key !== 'hash') pairs.push(`${key}=${value}`);
    });
    pairs.sort();
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(getBotToken()).digest();
    const calc = crypto.createHmac('sha256', secretKey).update(pairs.join('\n')).digest();
    const given = Buffer.from(hash, 'hex');
    if (given.length !== calc.length || !crypto.timingSafeEqual(given, calc)) {
      return { ok: false, error: 'Kontakt imzosi haqiqiy emas' };
    }
    const authDate = Number(params.get('auth_date') || 0);
    if (!authDate || Math.floor(Date.now() / 1000) - authDate > 15 * 60) {
      return { ok: false, error: 'Kontakt ma’lumoti eskirgan' };
    }
    const contact = JSON.parse(params.get('contact') || '{}');
    if (String(contact?.user_id || '') !== String(expectedUserId)) {
      return { ok: false, error: 'Faqat o‘zingizning Telegram raqamingiz qabul qilinadi' };
    }
    const digits = String(contact?.phone_number || '').replace(/\D/g, '');
    if (digits.length < 9) return { ok: false, error: 'Telefon raqami topilmadi' };
    return { ok: true, phone: `+${digits}` };
  } catch {
    return { ok: false, error: 'Kontakt ma’lumotini o‘qib bo‘lmadi' };
  }
}
