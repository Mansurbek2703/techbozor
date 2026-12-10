import { NextResponse } from 'next/server';
import { getSellerByLogin, createSeller, getSellerByTelegramId, getSellerAuthByLogin, DuplicateError } from '@/lib/storage';
import { verifyPassword } from '@/lib/password';
import { verifyTelegramUserInitData } from '@/lib/admin-auth';
import { signSellerToken } from '@/lib/seller-auth';
import { UZBEKISTAN_REGIONS } from '@/types';

export const dynamic = 'force-dynamic';

const LOGIN_RE = /^[a-zA-Z0-9_.-]{3,40}$/;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action } = body;

    // Telegram Mini App orqali kirish: faqat imzosi tekshirilgan initData (raw tgId qabul qilinmaydi)
    if (action === 'telegram_login') {
      const check = verifyTelegramUserInitData(String(body.initData || ''));
      if (!check.ok || !check.userId) {
        return NextResponse.json({ success: false, error: check.error || 'Telegram autentifikatsiyasi xato' }, { status: 401 });
      }
      const seller = await getSellerByTelegramId(check.userId);
      if (!seller) {
        return NextResponse.json({ success: false, error: 'Ushbu Telegram hisobi sotuvchi sifatida ro‘yxatdan o‘tmagan' }, { status: 404 });
      }
      if (seller.isBlocked) {
        return NextResponse.json({ success: false, error: 'Akkauntingiz administrator tomonidan bloklangan' }, { status: 403 });
      }
      return NextResponse.json({ success: true, data: seller, token: signSellerToken(seller.id), message: 'Telegram orqali kirildi' });
    }

    if (action === 'login') {
      const { login, password } = body;
      if (!login || !password) {
        return NextResponse.json({ success: false, error: 'Login va parol kiritilishi shart' }, { status: 400 });
      }
      const found = await getSellerAuthByLogin(String(login));
      // Parolsiz (faqat Telegram orqali ro'yxatdan o'tgan) akkauntga parol bilan kirib bo'lmaydi
      if (!found || !verifyPassword(String(password), found.passwordHash)) {
        return NextResponse.json({ success: false, error: 'Login yoki parol noto‘g‘ri' }, { status: 401 });
      }
      const seller = found.seller;
      if (seller.isBlocked) {
        return NextResponse.json({ success: false, error: 'Sizning akkauntingiz administrator tomonidan bloklangan' }, { status: 403 });
      }
      return NextResponse.json({ success: true, data: seller, token: signSellerToken(seller.id), message: 'Tizimga muvaffaqiyatli kirdingiz' });
    }

    if (action === 'register') {
      const { login, password, shopName, ownerName, phone, sellerType, regions, categories } = body;

      if (!login || !password || !shopName || !phone || !Array.isArray(regions) || regions.length === 0) {
        return NextResponse.json({ success: false, error: 'Barcha majburiy maydonlarni to‘ldiring' }, { status: 400 });
      }
      if (!LOGIN_RE.test(String(login))) {
        return NextResponse.json({ success: false, error: 'Login 3–40 ta lotin harfi, raqam, _ . - dan iborat bo‘lsin' }, { status: 400 });
      }
      if (String(password).length < 8) {
        return NextResponse.json({ success: false, error: 'Parol kamida 8 ta belgidan iborat bo‘lsin' }, { status: 400 });
      }
      if (regions.length > 3 || !regions.every((r: string) => (UZBEKISTAN_REGIONS as string[]).includes(r))) {
        return NextResponse.json({ success: false, error: 'Ko‘pi bilan 3 ta to‘g‘ri viloyat tanlang' }, { status: 400 });
      }
      if (await getSellerByLogin(String(login))) {
        return NextResponse.json({ success: false, error: 'Ushbu login band, boshqa login tanlang' }, { status: 409 });
      }
      // Mini App ichidan bo'lsa — Telegram akkauntni ham bog'laymiz (faqat imzolangan initData dan)
      const tg = body.initData ? verifyTelegramUserInitData(String(body.initData)) : null;

      const newSeller = await createSeller({
        login: String(login),
        password: String(password),
        shopName: String(shopName).slice(0, 120),
        ownerName: String(ownerName || shopName).slice(0, 120),
        phone: String(phone).slice(0, 30),
        sellerType: sellerType === 'individual' ? 'individual' : 'business',
        regions,
        categories: Array.isArray(categories) && categories.length ? categories.map(String) : ['tv', 'fridge', 'washing', 'ac', 'vacuum', 'stove', 'microwave'],
        ...(tg?.ok && tg.userId ? { telegramId: tg.userId, telegramUsername: tg.username || '' } : {}),
      });

      return NextResponse.json({
        success: true,
        data: newSeller,
        token: signSellerToken(newSeller.id),
        message: 'Muvaffaqiyatli ro‘yxatdan o‘tdingiz! Tizimga xush kelibsiz.',
      });
    }

    return NextResponse.json({ success: false, error: 'Noto‘g‘ri amal' }, { status: 400 });
  } catch (error) {
    if (error instanceof DuplicateError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 409 });
    }
    console.error('Seller auth error:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
