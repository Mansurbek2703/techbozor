import { NextResponse } from 'next/server';
import { createSeller, getSellerByTelegramId, getSellerAuthByLogin, getTgUser, DuplicateError } from '@/lib/storage';
import { sanitizeSpecialties } from '@/lib/specialties';
import { sanitizeDistricts } from '@/lib/districts';
import { verifyPassword } from '@/lib/password';
import { verifyTelegramUserInitData } from '@/lib/admin-auth';
import { signSellerToken } from '@/lib/seller-auth';
import { UZBEKISTAN_REGIONS } from '@/types';

export const dynamic = 'force-dynamic';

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

    /**
     * Soddalashtirilgan ro'yxatdan o'tish (faqat Telegram Mini App ichida):
     *   - korxona nomi YOKI ism (bitta maydon)
     *   - telefon: faqat shu Telegram akkauntning tasdiqlangan raqami (qo'lda yozilmaydi)
     *   - viloyatlar (hammasi ham mumkin) va ixtiyoriy tumanlar
     *   - qabul qilinadigan talab yo'nalishlari (ro'yxatdan yoki o'zi qo'shgan)
     *   - platforma shartlariga rozilik (majburiy)
     */
    if (action === 'register') {
      const tg = verifyTelegramUserInitData(String(body.initData || ''));
      if (!tg.ok || !tg.userId) {
        return NextResponse.json({ success: false, error: 'Ro‘yxatdan o‘tish faqat @arzonoling_bot ichida mumkin' }, { status: 401 });
      }
      if (await getSellerByTelegramId(tg.userId)) {
        return NextResponse.json({ success: false, error: 'Bu Telegram akkaunt allaqachon sotuvchi sifatida ro‘yxatdan o‘tgan' }, { status: 409 });
      }
      const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      if (name.length < 2) {
        return NextResponse.json({ success: false, error: 'Korxona nomi yoki ismingizni kiriting' }, { status: 400 });
      }
      const tgProfile = await getTgUser(tg.userId);
      if (!tgProfile?.phone) {
        return NextResponse.json({ success: false, code: 'PHONE_REQUIRED', error: 'Avval Telegram raqamingizni ulashing' }, { status: 409 });
      }
      const regions: string[] = Array.isArray(body.regions)
        ? Array.from(new Set<string>(body.regions.map(String))).filter((r) => (UZBEKISTAN_REGIONS as string[]).includes(r))
        : [];
      if (regions.length === 0) {
        return NextResponse.json({ success: false, error: 'Kamida bitta viloyatni tanlang' }, { status: 400 });
      }
      const districts = sanitizeDistricts(body.districts, regions);
      const specialties = sanitizeSpecialties(body.specialties);
      if (specialties.length === 0) {
        return NextResponse.json({ success: false, error: 'Qaysi turdagi talablarni qabul qilishingizni tanlang' }, { status: 400 });
      }
      if (body.termsAccepted !== true) {
        return NextResponse.json({ success: false, error: 'Platforma shartlariga rozilik bildirishingiz shart' }, { status: 400 });
      }

      const newSeller = await createSeller({
        login: `tg_${tg.userId}`,
        shopName: name,
        ownerName: name,
        phone: tgProfile.phone,
        sellerType: 'business',
        regions: regions as any,
        districts,
        categories: [],
        specialties,
        telegramId: tg.userId,
        telegramUsername: tg.username || '',
        deliveryAgreed: true,
        termsAcceptedAt: new Date().toISOString(),
      });

      return NextResponse.json({
        success: true,
        data: newSeller,
        token: signSellerToken(newSeller.id),
        message: 'Muvaffaqiyatli ro‘yxatdan o‘tdingiz! Endi sizga mos talablar Telegram botga keladi.',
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
