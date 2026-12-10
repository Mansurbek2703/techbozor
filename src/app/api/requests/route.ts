import { NextResponse } from 'next/server';
import { getRequests, createRequest, deleteRequestById, upsertTgUser, getExtraAdminChatIds } from '@/lib/storage';
import { notifySellersAboutNewRequest } from '@/lib/sms';
import { verifyAdminRequest } from '@/lib/admin-auth';
import { telegramApiUrl, getAdminTelegramIds, getAppUrl, escapeHtml } from '@/lib/config';
import { getTelegramUserFromRequest } from '@/lib/seller-auth';
import { UZBEKISTAN_REGIONS } from '@/types';

async function notifyAdminsTelegram(req: any) {
  try {
    const adminIds: string[] = Array.from(
      new Set([...getAdminTelegramIds(), ...(await getExtraAdminChatIds())])
    );

    // Agar Telegram user telefon raqami bo'lsa, bazaga saqlab qo'yamiz (avtomatik to'ldirish uchun)
    if (req.telegramUserId && req.buyerPhone) {
      await upsertTgUser({
        tgId: String(req.telegramUserId),
        phone: req.buyerPhone,
        username: req.telegramUsername || '',
        firstName: req.buyerName || '',
      });
    }

    if (adminIds.length === 0) return;

    const text =
      `🔥 <b>YANGI ARZON NARX TALABI (${req.id})!</b>\n\n` +
      `📦 <b>Tovar:</b> ${escapeHtml(req.productTitle || req.description)}\n` +
      (req.currentStore ? `🏪 <b>Joriy do‘kon:</b> ${escapeHtml(req.currentStore)}\n` : '') +
      (req.currentPrice ? `💰 <b>Joriy narx:</b> ${escapeHtml(req.currentPrice)}\n` : '') +
      `📍 <b>Hudud:</b> ${escapeHtml(req.region)}\n` +
      `👤 <b>Mijoz:</b> ${escapeHtml(req.buyerName)}${req.telegramUsername ? ` (@${escapeHtml(req.telegramUsername)})` : ''}\n` +
      `📞 <b>Tel:</b> ${escapeHtml(req.buyerPhone)}\n\n` +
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
    // Telegram ID faqat imzolangan initData dan — aks holda begona odamga xabar yuborish/raqamini bog'lash mumkin bo'lardi
    const tgUser = getTelegramUserFromRequest(request);

    if (!body.buyerPhone || (!body.description && !body.productTitle)) {
      return NextResponse.json({ 
        success: false, 
        error: 'Telefon raqami va mahsulot nomi kiritilishi shart' 
      }, { status: 400 });
    }

    const newReq = await createRequest({
      buyerName: String(body.buyerName || tgUser?.firstName || 'Telegram Mijoz').slice(0, 80),
      buyerPhone: String(body.buyerPhone).slice(0, 30),
      category: body.category || 'other',
      description: body.description || `${body.productTitle} — eng arzon taklif so‘rovi`,
      budget: Number(String(body.budget || body.currentPrice || '0').replace(/\D/g, '')) || 0,
      region: (UZBEKISTAN_REGIONS as string[]).includes(body.region) ? body.region : 'Toshkent shahri',
      district: body.district || '',
      specifications: body.specifications || {},
      durationDays: Number(body.durationDays) || 7,
      smsConsent: body.smsConsent !== false,
      telegramUserId: tgUser?.userId,
      telegramUsername: tgUser?.username || undefined,
      productTitle: body.productTitle || undefined,
      currentPrice: body.currentPrice || undefined,
      currentStore: body.currentStore || undefined,
      productUrl: body.productUrl || undefined,
      aiExtracted: body.aiExtracted,
    });

    // Adminlarga Telegram orqali xabar berish, sotuvchilarga SMS va xaridorga 24 soatlik bildirishnoma
    const buyerNotifyPromise = newReq.telegramUserId
      ? fetch(telegramApiUrl('sendMessage'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: newReq.telegramUserId,
            text: `✅ <b>Talabingiz (${newReq.id}) qabul qilindi!</b>\n\n📦 <b>Mahsulot:</b> ${escapeHtml(newReq.productTitle || newReq.description)}\n⏳ <b>24 soat davomida sizga javob yoziladi!</b>`,
            parse_mode: 'HTML',
          }),
        }).catch(() => null)
      : Promise.resolve(null);

    const [notificationResult] = await Promise.all([
      notifySellersAboutNewRequest(newReq),
      notifyAdminsTelegram(newReq),
      buyerNotifyPromise,
    ]);

    return NextResponse.json({ 
      success: true, 
      data: newReq,
      notifiedSellers: notificationResult.sellers,
      notifiedCount: notificationResult.notifiedCount,
      message: 'Talabingiz qabul qilindi! 24 soat davomida sizga Telegram bot orqali yoki qo‘ng‘iroq qilib javob yoziladi.'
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
