import { NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/admin-auth';
import { sendTelegramMessage, escapeHtml, getAppUrl } from '@/lib/config';
import { getRequestById, createAdminOffer, getTgUser, ADMIN_SELLER_ID } from '@/lib/storage';

export const dynamic = 'force-dynamic';

const fmt = (n: number) => n.toLocaleString('uz-UZ').replace(/,/g, ' ');

/** "+998 90 123-45-67" -> "+998901234567"; 9 xonadan qisqa bo'lsa bo'sh satr */
function cleanPhone(v: unknown): string {
  const digits = String(v || '').replace(/\D/g, '');
  return digits.length >= 9 ? `+${digits}` : '';
}

/**
 * Admin taklifi: xaridorga oddiy sotuvchi taklifi kabi ko'rinadi (talab ochiq qoladi).
 * Xaridor Telegram'da xabar oladi va «Qabul qilaman» bossagina bitim tuziladi, shunda admin raqami unga ochiladi.
 */
export async function POST(request: Request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 403 });
    }
    const body = await request.json().catch(() => ({}));
    const { requestId, offerPrice, productUrl } = body;
    const message = String(body.message || '').trim().slice(0, 1000);

    const cleanPrice = Number(String(offerPrice ?? '').replace(/\D/g, '')) || 0;
    if (!requestId || cleanPrice <= 0) {
      return NextResponse.json({ success: false, error: 'Narxni faqat raqam bilan kiriting (masalan: 3 450 000)' }, { status: 400 });
    }

    const targetReq = await getRequestById(String(requestId));
    if (!targetReq) {
      return NextResponse.json({ success: false, error: 'Talab topilmadi' }, { status: 404 });
    }

    // Aloqa raqami: formadagi raqam, bo'lmasa adminning Telegram'da tasdiqlangan o'z raqami
    const adminPhone = cleanPhone(body.adminPhone) || cleanPhone((await getTgUser(String(auth.adminId)))?.phone);
    if (!adminPhone) {
      return NextResponse.json({ success: false, error: 'Aloqa raqamingizni kiriting — xaridor taklifni qabul qilgach shu raqamga qo‘ng‘iroq qiladi' }, { status: 400 });
    }

    const formattedPrice = `${fmt(cleanPrice)} so‘m`;
    const saved = await createAdminOffer(
      targetReq.id,
      {
        sellerId: ADMIN_SELLER_ID,
        sellerName: 'Arzon oling admini',
        sellerShopName: 'Arzon oling maxsus taklifi',
        sellerPhone: adminPhone,
        sellerRegion: targetReq.region || 'Toshkent shahri',
        productName: targetReq.productTitle || targetReq.description,
        brand: '',
        model: '',
        price: cleanPrice,
        condition: 'new',
        description: message || `Siz so‘ragan mahsulot uchun maxsus taklif: ${formattedPrice}`,
      },
      `${formattedPrice}${message ? ` — ${message}` : ''}`
    );
    if (!saved.ok || !saved.offer) {
      return NextResponse.json({ success: false, error: saved.error || 'Taklifni saqlab bo‘lmadi' }, { status: saved.notFound ? 404 : 409 });
    }

    // Xaridorga bot orqali xabar; tugma talab sahifasini Mini App ichida ochadi (u yerda «Qabul qilaman»)
    let telegramSent = false;
    if (targetReq.telegramUserId) {
      const link = productUrl && /^https?:\/\//.test(String(productUrl)) ? String(productUrl) : '';
      telegramSent = await sendTelegramMessage(
        targetReq.telegramUserId,
        `🎉 <b>Talabingizga yangi taklif!</b>\n\n` +
          `📦 ${escapeHtml(targetReq.productTitle || targetReq.description)}\n` +
          (targetReq.currentPrice ? `📉 Do‘kondagi narx: ${escapeHtml(targetReq.currentPrice)}\n` : '') +
          `💰 <b>${escapeHtml(formattedPrice)}</b>\n🏪 Arzon oling maxsus taklifi\n` +
          (message ? `💬 ${escapeHtml(message)}\n` : '') +
          (link ? `🔗 <a href="${escapeHtml(link).replace(/"/g, '&quot;')}">Havola orqali ko‘rish</a>\n` : '') +
          `\nTaklif ma’qul bo‘lsa «Qabul qilaman» tugmasini bosing — shu zahoti sotuvchi raqami sizga ochiladi.`,
        {
          disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [[{ text: 'Taklifni ko‘rish', web_app: { url: `${getAppUrl()}/request/${targetReq.id}` } }]] },
        }
      );
    }

    return NextResponse.json({
      success: true,
      offer: saved.offer,
      telegramSent,
      message: telegramSent
        ? 'Taklif xaridorga Telegram bot orqali yuborildi. U qabul qilsa, sizga xabar keladi.'
        : `Taklif saqlandi, lekin xaridorga Telegram xabari yetmadi (botni to‘xtatgan bo‘lishi mumkin). Unga qo‘ng‘iroq qiling: ${targetReq.buyerPhone}`,
    });
  } catch (error: any) {
    console.error('[admin send-offer error]:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi: taklif yuborilmadi' }, { status: 500 });
  }
}
