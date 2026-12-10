import { NextResponse } from 'next/server';
import { getTgUser, upsertTgUser } from '@/lib/storage';
import { getTelegramUserFromRequest } from '@/lib/seller-auth';
import { verifyTelegramContactResponse } from '@/lib/admin-auth';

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
    // Telefon qo'lda yozilmaydi: faqat Telegram requestContact imzolangan javobidan (o'z akkaunti raqami)
    let phone: string | undefined;
    if (body.contactResponse) {
      const v = verifyTelegramContactResponse(String(body.contactResponse), tg.userId);
      if (!v.ok) return NextResponse.json({ success: false, error: v.error }, { status: 400 });
      phone = v.phone;
    }
    const region = body.region ? String(body.region).trim().slice(0, 60) : undefined;
    if (!phone && !region) {
      return NextResponse.json({ success: false, error: 'contactResponse yoki region talab qilinadi' }, { status: 400 });
    }
    const user = await upsertTgUser({ tgId: tg.userId, phone: phone || null, region: region || null, username: tg.username, firstName: tg.firstName });
    return NextResponse.json({ success: true, phone: user.phone || null, region: user.region || null });
  } catch (e: any) {
    console.error('[user/contact]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
