import { NextResponse } from 'next/server';
import { getTgUser, upsertTgUser } from '@/lib/storage';
import { getTelegramUserFromRequest } from '@/lib/seller-auth';

export const dynamic = 'force-dynamic';

/**
 * Foydalanuvchi faqat O'ZINING telefon/hududini o'qiydi va yozadi.
 * tgId so'rov parametridan emas, imzosi tekshirilgan Telegram initData (x-telegram-init-data) dan olinadi.
 */
export async function GET(request: Request) {
  const tg = getTelegramUserFromRequest(request);
  if (!tg) return NextResponse.json({ success: false, error: 'Telegram autentifikatsiyasi kerak', phone: null, region: null }, { status: 401 });
  const user = await getTgUser(tg.userId);
  return NextResponse.json({
    success: true,
    phone: user?.phone || null,
    region: user?.region || null,
    username: user?.username || tg.username || null,
    firstName: user?.firstName || tg.firstName || null,
  });
}

export async function POST(request: Request) {
  const tg = getTelegramUserFromRequest(request);
  if (!tg) return NextResponse.json({ success: false, error: 'Telegram autentifikatsiyasi kerak' }, { status: 401 });
  try {
    const body = await request.json();
    const phone = body.phone ? String(body.phone).trim().slice(0, 30) : undefined;
    const region = body.region ? String(body.region).trim().slice(0, 60) : undefined;
    if (!phone && !region) {
      return NextResponse.json({ success: false, error: 'phone yoki region talab qilinadi' }, { status: 400 });
    }
    const user = await upsertTgUser({ tgId: tg.userId, phone: phone || null, region: region || null, username: tg.username, firstName: tg.firstName });
    return NextResponse.json({ success: true, phone: user.phone || null, region: user.region || null });
  } catch (e: any) {
    console.error('[user/contact]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
