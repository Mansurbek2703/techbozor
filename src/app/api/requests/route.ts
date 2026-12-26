import { canAskCheaper } from '@/lib/appliances';
import { NextResponse } from 'next/server';
import { getRequests, getRequestsOfBuyer, createRequest, deleteRequestById, getTgUser, getExtraAdminChatIds, countOpenRequestsOfBuyer, REQUEST_TTL_HOURS } from '@/lib/storage';

/** Bitta xaridor bir vaqtda ochiq tuta oladigan talablar soni (soxta talablardan himoya) */
const MAX_OPEN_REQUESTS = 3;
import { notifySellersAboutNewRequest } from '@/lib/sms';
import { verifyAdminRequest, adminPanelButton } from '@/lib/admin-auth';
import { telegramApiUrl, getAdminTelegramIds, getAppUrl, escapeHtml, sendTelegramMessage } from '@/lib/config';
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
      (req.deliveryAddress ? `🏠 <b>Manzil:</b> ${escapeHtml(req.deliveryAddress)}\n` : '') +
      (req.deliveryLat != null && req.deliveryLng != null ? `🗺 <a href="https://maps.google.com/?q=${req.deliveryLat},${req.deliveryLng}">Xaritada ko‘rish</a>\n` : '') +
      `👤 <b>Mijoz:</b> ${escapeHtml(req.buyerName)}${req.telegramUsername ? ` (@${escapeHtml(req.telegramUsername)})` : ''}\n` +
      `📞 <b>Tel (Telegram akkaunt raqami):</b> ${escapeHtml(req.buyerPhone)}\n` +
      `🏪 <b>Mos sotuvchilarga yuborildi:</b> ${req.__notifiedCount ?? 0} ta`;

    // Tugma Mini App sifatida ochiladi (oddiy havola Telegram imzosisiz ochilib, panel kirishni rad etardi)
    await Promise.allSettled(
      adminIds.map((chatId) =>
        sendTelegramMessage(chatId, text, {
          disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [[adminPanelButton(chatId, { requestId: req.id, text: '📲 Taklif yuborish (Admin panel)' })]] },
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
    const { searchParams: sp } = new URL(request.url);
    // «So'rovlarim»: xaridor faqat O'Z talablarini ko'radi (Telegram ID imzolangan initData dan olinadi)
    if (sp.get('mine') === '1') {
      const tgUser = getTelegramUserFromRequest(request);
      if (!tgUser) {
        return NextResponse.json(
          { success: false, code: 'NO_TELEGRAM', error: 'So‘rovlaringizni ko‘rish uchun ilovani Telegram bot orqali oching.' },
          { status: 401 }
        );
      }
      const list = await getRequestsOfBuyer(tgUser.userId);
      return NextResponse.json({
        success: true,
        serverTime: new Date().toISOString(),
        data: list.map(({ request: r, offersCount, bestPrice }) => ({
          id: r.id,
          productTitle: r.productTitle || r.description,
          currentPrice: r.currentPrice || null,
          currentStore: r.currentStore || null,
          budget: r.budget,
          region: r.region,
          district: r.district,
          status: r.status,
          createdAt: r.createdAt,
          expiresAt: r.expiresAt,
          dealConfirmed: Boolean(r.dealConfirmedAt),
          offersCount,
          bestPrice,
        })),
      });
    }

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
        { success: false, error: 'So‘rov faqat Telegram bot (Mini App) orqali yuboriladi.' },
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
    // Tugma yashirilgan tovarga so'rov to'g'ridan-to'g'ri API orqali ham yuborilmaydi
    if (!canAskCheaper({ title: String(body.productTitle || body.description || ''), category: String(body.category || '') })) {
      return NextResponse.json({ success: false, code: 'NOT_APPLIANCE', error: 'Hozircha arzonroq taklif so‘rovi faqat maishiy texnika uchun qabul qilinadi.' }, { status: 400 });
    }
    const region = (UZBEKISTAN_REGIONS as string[]).includes(body.region) ? body.region : null;
    if (!region) {
      return NextResponse.json({ success: false, error: 'Viloyatni tanlang' }, { status: 400 });
    }
    const district = String(body.district || '');
    if (!isValidDistrict(region, district)) {
      return NextResponse.json({ success: false, error: 'Tumanni tanlang' }, { status: 400 });
    }

    if ((await countOpenRequestsOfBuyer(tgUser.userId)) >= MAX_OPEN_REQUESTS) {
      return NextResponse.json(
        { success: false, code: 'TOO_MANY_OPEN', error: `Sizda ${MAX_OPEN_REQUESTS} ta ochiq so‘rov bor. Yangisini qoldirish uchun avval bittasini yoping yoki yakunlang.` },
        { status: 429 }
      );
    }
    const lat = Number(body.deliveryLat);
    const lng = Number(body.deliveryLng);
    // O'zbekiston hududidan tashqaridagi koordinata qabul qilinmaydi
    const hasGeo = Number.isFinite(lat) && Number.isFinite(lng) && lat >= 37 && lat <= 46 && lng >= 55.9 && lng <= 73.2;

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
      deliveryAddress: body.deliveryAddress ? String(body.deliveryAddress).trim().slice(0, 300) || undefined : undefined,
      ...(hasGeo ? { deliveryLat: lat, deliveryLng: lng } : {}),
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
            `✅ <b>So‘rovingiz (${newReq.id}) qabul qilindi!</b>\n\n📦 <b>Mahsulot:</b> ${escapeHtml(newReq.productTitle || newReq.description)}\n` +
            `📍 ${escapeHtml(newReq.region)}, ${escapeHtml(newReq.district || '')}\n` +
            (notificationResult.notifiedCount > 0
              ? `⏳ <b>So‘rov ${REQUEST_TTL_HOURS} soat amal qiladi.</b> ${notificationResult.notifiedCount} ta sotuvchiga yuborildi, takliflar kelishi bilan shu botga xabar keladi.`
              : `⏳ <b>So‘rov ${REQUEST_TTL_HOURS} soat amal qiladi.</b> Hozircha tumaningizda bu yo‘nalishda ro‘yxatdan o‘tgan sotuvchi yo‘q. So‘rovingiz administratorga yuborildi, u sotuvchi topishga harakat qiladi.`),
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: [[{ text: 'So‘rovni kuzatish', web_app: { url: `${getAppUrl()}/request/${newReq.id}` } }]] },
        }),
      }).catch(() => null),
    ]);

    return NextResponse.json({
      success: true,
      data: { id: newReq.id, expiresAt: newReq.expiresAt, region: newReq.region, district: newReq.district },
      notifiedCount: notificationResult.notifiedCount,
      message:
        notificationResult.notifiedCount > 0
          ? `So‘rovingiz ${notificationResult.notifiedCount} ta sotuvchiga yuborildi. ${REQUEST_TTL_HOURS} soat ichida kelgan takliflar haqida Telegram bot xabar beradi.`
          : `So‘rovingiz qabul qilindi. Hozircha tumaningizda bu yo‘nalishda sotuvchi yo‘q, shuning uchun so‘rov administratorga yuborildi.`,
    });
  } catch (error) {
    console.error('Error creating request:', error);
    return NextResponse.json({ success: false, error: 'So‘rovni saqlashda xatolik yuz berdi' }, { status: 500 });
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
