import { NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/admin-auth';
import { telegramApiUrl, escapeHtml } from '@/lib/config';
import { getRequestById, createAdminOffer } from '@/lib/storage';

export async function POST(request: Request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 403 });
    }
    const body = await request.json();
    const { requestId, offerPrice, message, productUrl, adminPhone } = body;

    if (!requestId || !offerPrice) {
      return NextResponse.json({ success: false, error: 'requestId va yangi narx kiritilishi shart' }, { status: 400 });
    }

    const targetReq = await getRequestById(String(requestId));
    if (!targetReq) {
      return NextResponse.json({ success: false, error: 'Talab topilmadi' }, { status: 404 });
    }

    const cleanPrice = Number(String(offerPrice).replace(/\D/g, '')) || 0;
    const formattedPrice = cleanPrice > 0 ? `${cleanPrice.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m` : String(offerPrice);

    // Taklifni saqlash va talabni yopish — bitta tranzaksiyada
    const saved = await createAdminOffer(targetReq.id, {
      sellerId: 'ADMIN',
      sellerName: 'Bosh Admin (Iqtisodchi)',
      sellerShopName: 'Iqtisodchi Maxsus Taklif',
      sellerPhone: adminPhone || '+998901234567',
      sellerRegion: targetReq.region || 'Toshkent shahri',
      productName: targetReq.productTitle || targetReq.description,
      brand: '',
      model: '',
      price: cleanPrice,
      condition: 'new',
      description: message || `Siz so‘ragan mahsulot uchun eng arzon maxsus taklif: ${formattedPrice}`,
    }, `${formattedPrice} — ${message || 'Yuborildi'}`);
    if (!saved) {
      return NextResponse.json({ success: false, error: 'Talab topilmadi' }, { status: 404 });
    }
    const newOffer = saved.offer;

    // Mijozga Telegram Bot orqali xabar yuborish
    let telegramSent = false;
    if (targetReq.telegramUserId) {
      const tgText =
        `🎉 <b>Sizning arzon narx talabingiz bo‘yicha YANGI TAKLIF!</b>\n\n` +
        `📦 <b>Mahsulot:</b> ${escapeHtml(targetReq.productTitle || targetReq.description)}\n` +
        (targetReq.currentPrice ? `📉 <b>Avvalgi narx:</b> ${escapeHtml(targetReq.currentPrice)}\n` : '') +
        `🔥 <b>Bizning taklif narximiz:</b> <b>${escapeHtml(formattedPrice)}</b>\n` +
        (message ? `💬 <b>Izoh:</b> ${escapeHtml(message)}\n` : '') +
        (adminPhone ? `📞 <b>Aloqa:</b> ${escapeHtml(adminPhone)}\n` : '') +
        (productUrl && /^https?:\/\//.test(String(productUrl)) ? `🔗 <a href="${escapeHtml(productUrl).replace(/"/g, '&quot;')}">Havola orqali ko‘rish</a>\n` : '') +
        `\n<i>Buyurtmani tasdiqlash uchun yuqoridagi raqamga qo‘ng‘iroq qiling yoki botga javob yozing!</i>`;

      try {
        const tgRes = await fetch(telegramApiUrl('sendMessage'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: targetReq.telegramUserId,
            text: tgText,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
        });
        const tgData = await tgRes.json();
        telegramSent = Boolean(tgData?.ok);
      } catch (e) {
        console.warn('[Telegram send-offer error]:', e);
      }
    }

    return NextResponse.json({
      success: true,
      offer: newOffer,
      telegramSent,
      message: telegramSent
        ? 'Taklif saqlandi va mijozga Telegram bot orqali yuborildi!'
        : 'Taklif saqlandi (mijoz Telegram ID bo‘lmagani uchun telefon orqali bog‘lanishingiz mumkin).',
    });
  } catch (error: any) {
    console.error('[admin send-offer error]:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Server xatoligi' }, { status: 500 });
  }
}
