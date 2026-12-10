import { NextResponse } from 'next/server';
import { getRequests, createRequest, deleteRequestById, getTgUser, getExtraAdminChatIds, REQUEST_TTL_HOURS } from '@/lib/storage';
import { notifySellersAboutNewRequest } from '@/lib/sms';
import { verifyAdminRequest } from '@/lib/admin-auth';
import { telegramApiUrl, getAdminTelegramIds, getAppUrl, escapeHtml } from '@/lib/config';
import { getTelegramUserFromRequest } from '@/lib/seller-auth';
import { UZBEKISTAN_REGIONS } from '@/types';
import { isValidDistrict } from '@/lib/districts';

async function notifyAdminsTelegram(req: any) {
  try {
    const adminIds: string[] = Array.from(
      new Set([...getAdminTelegramIds(), ...(await getExtraAdminChatIds())])
    );

    if (adminIds.length === 0) return;

    const text =
      `🔥 <b>YANGI ARZON NARX TALABI (${req.id})!</b>\n\n` +
      `📦 <b>Tovar:</b> ${escapeHtml(req.productTitle || req.description)}\n` +
      (req.currentStore ? `🏪 <b>Joriy do‘kon:</b> ${escapeHtml(req.currentStore)}\n` : '') +
      (req.currentPrice ? `💰 <b>Joriy narx:</b> ${escapeHtml(req.currentPrice)}\n` : '') +
      `📍 <b>Hudud:</b> ${escapeHtml(req.region)}${req.district ? `, ${escapeHtml(req.district)}` : ''}\n` +
      `👤 <b>Mijoz:</b> ${escapeHtml(req.buyerName)}${req.telegramUsername ? ` (@${escapeHtml(req.telegramUsername)})` : ''}\n` +
      `📞 <b>Tel (Telegram akkaunt raqami):</b> ${escapeHtml(req.buyerPhone)}\n` +
      `🏪 <b>Mos sotuvchilarga yuborildi:</b> ${req.__notifiedCount ?? 0} ta\n\n` +
      `👉 <a href="${getAppUrl()}/admin">Admin panelda taklif yuborish</a>`;

    await Promise.allSettled(
      adminIds.map((chatId) =>
        fetch(telegramApiUrl('sendMessage'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
        })
      )
    );
  } catch (e) {
    console.warn('[notifyAdminsTelegram error]:', e);
  }
}

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    // Faqat Adminlar xaridorlarning "Yanada arzonroq" talablarini ko'ra oladi
    const auth = verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const region = searchParams.get('region');
    const status = searchParams.get('status');

    const requests = await getRequests({
      category: category || undefined,
      region: region || undefined,
      status: status || undefined,
    });

    return NextResponse.json({ success: true, data: requests });
  } catch (error) {
    console.error('Error fetching requests:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    // Telegram ID faqat imzolangan initData dan — begona odam nomidan talab yuborib bo'lmaydi
    const tgUser = getTelegramUserFromRequest(request);
    if (!tgUser) {
      return NextResponse.json(
        { success: false, error: 'Talab faqat Telegram bot (Mini App) orqali yuboriladi.' },
        { status: 401 }
      );
    }
    // Telefon raqami qo'lda kiritilmaydi: faqat shu Telegram akkauntning tasdiqlangan raqami
    const tgProfile = await getTgUser(tgUser.userId);
    if (!tgProfile?.phone) {
      return NextResponse.json(
        { success: false, code: 'PHONE_REQUIRED', error: 'Avval Telegram raqamingizni ulashing.' },
        { status: 409 }
      );
    }
    if (!body.description && !body.productTitle) {
      return NextResponse.json({ success: false, error: 'Mahsulot nomi kiritilishi shart' }, { status: 400 });
    }
    const region = (UZBEKISTAN_REGIONS as string[]).includes(body.region) ? body.region : null;
    if (!region) {
      return NextResponse.json({ success: false, error: 'Viloyatni tanlang' }, { status: 400 });
    }
    const district = String(body.district || '');
    if (!isValidDistrict(region, district)) {
      return NextResponse.json({ success: false, error: 'Tumanni tanlang' }, { status: 400 });
    }

    const newReq = await createRequest({
      buyerName: String(tgUser.firstName || tgProfile.firstName || 'Telegram mijoz').slice(0, 80),
      buyerPhone: tgProfile.phone,
      category: String(body.category || 'other').slice(0, 40),
      description: String(body.description || `${body.productTitle} — arzonroq taklif so‘rovi`).slice(0, 2000),
      budget: Number(String(body.budget || body.currentPrice || '0').replace(/\D/g, '')) || 0,
      region: region as any,
      district,
      specifications: typeof body.specifications === 'object' && body.specifications ? body.specifications : {},
      durationHours: REQUEST_TTL_HOURS,
      smsConsent: true,
      telegramUserId: tgUser.userId,
      telegramUsername: tgUser.username || undefined,
      productTitle: body.productTitle ? String(body.productTitle).slice(0, 300) : undefined,
      currentPrice: body.currentPrice ? String(body.currentPrice).slice(0, 60) : undefined,
      currentStore: body.currentStore ? String(body.currentStore).slice(0, 80) : undefined,
      productUrl: /^https?:\/\//.test(String(body.productUrl || '')) ? String(body.productUrl).slice(0, 1000) : undefined,
      aiExtracted: body.aiExtracted,
    });

    // Avval mos sotuvchilarga (faqat yo'nalishi va hududi mos keladiganlarga), keyin adminga va xaridorga
    const notificationResult = await notifySellersAboutNewRequest(newReq);
    await Promise.all([
      notifyAdminsTelegram({ ...newReq, __notifiedCount: notificationResult.notifiedCount }),
      fetch(telegramApiUrl('sendMessage'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: tgUser.userId,
          text:
            `✅ <b>Talabingiz (${newReq.id}) qabul qilindi!</b>\n\n📦 <b>Mahsulot:</b> ${escapeHtml(newReq.productTitle || newReq.description)}\n` +
            `📍 ${escapeHtml(newReq.region)}, ${escapeHtml(newReq.district || '')}\n` +
            `⏳ <b>Talab ${REQUEST_TTL_HOURS} soat amal qiladi.</b> Sotuvchilar takliflarini shu botga yuboradi.`,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: [[{ text: 'Talabni kuzatish', web_app: { url: `${getAppUrl()}/request/${newReq.id}` } }]] },
        }),
      }).catch(() => null),
    ]);

    return NextResponse.json({
      success: true,
      data: { id: newReq.id, expiresAt: newReq.expiresAt, region: newReq.region, district: newReq.district },
      notifiedCount: notificationResult.notifiedCount,
      message: `Talabingiz qabul qilindi! ${REQUEST_TTL_HOURS} soat davomida mos sotuvchilar takliflarini Telegram bot orqali yuboradi.`,
    });
  } catch (error) {
    console.error('Error creating request:', error);
    return NextResponse.json({ success: false, error: 'Talabni saqlashda xatolik yuz berdi' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'id talab qilinadi' }, { status: 400 });
    }
    const ok = await deleteRequestById(id);
    return NextResponse.json({ success: ok, message: ok ? 'Talab o‘chirildi' : 'Talab topilmadi' });
  } catch {
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
