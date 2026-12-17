import { NextResponse } from 'next/server';
import { getRequestById, confirmDealByCode, confirmDealByBuyer, getOfferById, getSellerById } from '@/lib/storage';
import { getTelegramUserFromRequest, verifySellerRequest } from '@/lib/seller-auth';
import { sendTelegramMessage, escapeHtml, getAppUrl } from '@/lib/config';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * Savdo tasdig'i (bitimdan keyin tovar topshirilgani):
 *  - action 'seller_code'   — sotuvchi xaridor aytgan 4 xonali savdo kodini kiritadi;
 *  - action 'buyer_confirm' — xaridor tovarni olganini tasdiqlaydi va sotuvchini baholaydi (1-5, narx va'dadagidekmi).
 * Ikkalasi ham savdoni tasdiqlaydi; xaridor bahoni keyinroq ham qo'sha oladi.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    if (!rateLimit('deal', request, 40, 60 * 60 * 1000)) {
      return NextResponse.json({ success: false, error: 'Urinishlar juda ko‘p. Keyinroq qayta urining.' }, { status: 429 });
    }
    const body = await request.json().catch(() => ({}));
    const reqItem = await getRequestById(params.id);
    if (!reqItem) return NextResponse.json({ success: false, error: 'Talab topilmadi' }, { status: 404 });

    if (body.action === 'seller_code') {
      const auth = await verifySellerRequest(request);
      if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      const code = String(body.code || '').replace(/\D/g, '');
      if (code.length !== 4) return NextResponse.json({ success: false, error: '4 xonali savdo kodini kiriting' }, { status: 400 });
      const res = await confirmDealByCode(reqItem.id, auth.seller!.id, code);
      if (!res.ok) return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      if (reqItem.telegramUserId && !reqItem.dealConfirmedAt) {
        await sendTelegramMessage(
          reqItem.telegramUserId,
          `✅ <b>Savdo tasdiqlandi</b>\n\n📦 ${escapeHtml(reqItem.productTitle || reqItem.description)}\n🏪 ${escapeHtml(auth.seller!.shopName)}\n\nXaridingiz muborak! Sotuvchini baholasangiz, boshqa xaridorlarga yordam berasiz.`,
          { reply_markup: { inline_keyboard: [[{ text: '⭐ Baholash', web_app: { url: `${getAppUrl()}/request/${reqItem.id}` } }]] } }
        ).catch(() => false);
      }
      return NextResponse.json({ success: true, message: 'Savdo tasdiqlandi' });
    }

    if (body.action === 'buyer_confirm') {
      const tg = getTelegramUserFromRequest(request);
      if (!tg || !reqItem.telegramUserId || tg.userId !== reqItem.telegramUserId) {
        return NextResponse.json({ success: false, error: 'Faqat talab egasi tasdiqlay oladi' }, { status: 403 });
      }
      const wasConfirmed = Boolean(reqItem.dealConfirmedAt);
      const res = await confirmDealByBuyer(reqItem.id, {
        received: body.received !== false,
        rating: Number.isInteger(body.rating) ? body.rating : undefined,
        priceKept: typeof body.priceKept === 'boolean' ? body.priceKept : undefined,
        review: typeof body.review === 'string' ? body.review : undefined,
      });
      if (!res.ok) return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      if (!wasConfirmed && reqItem.acceptedOfferId) {
        const offer = await getOfferById(reqItem.acceptedOfferId);
        const seller = offer ? await getSellerById(offer.sellerId) : null;
        if (seller?.telegramId) {
          await sendTelegramMessage(
            seller.telegramId,
            `✅ <b>Xaridor savdoni tasdiqladi</b>\n\n📦 ${escapeHtml(offer!.productName)}\n🧾 Talab: ${escapeHtml(reqItem.id)}` +
              (Number.isInteger(body.rating) ? `\n⭐ Baho: ${body.rating}/5` : '')
          ).catch(() => false);
        }
      }
      return NextResponse.json({ success: true, data: res.request, message: 'Rahmat! Savdo tasdiqlandi.' });
    }

    return NextResponse.json({ success: false, error: 'Noto‘g‘ri amal' }, { status: 400 });
  } catch (error) {
    console.error('[deal]', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
