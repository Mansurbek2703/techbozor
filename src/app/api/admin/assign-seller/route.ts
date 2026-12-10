import { NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/admin-auth';
import { telegramApiUrl, escapeHtml } from '@/lib/config';
import { getRequestById, getSellerById, assignRequestToSeller } from '@/lib/storage';

export async function POST(request: Request) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 403 });
    }

    const body = await request.json();
    const { requestId, sellerId, note } = body;
    if (!requestId || !sellerId) {
      return NextResponse.json({ success: false, error: 'requestId va sellerId talab qilinadi' }, { status: 400 });
    }

    const [found, seller] = await Promise.all([getRequestById(String(requestId)), getSellerById(String(sellerId))]);
    if (!found || !seller) {
      return NextResponse.json({ success: false, error: 'Talab yoki sotuvchi topilmadi' }, { status: 404 });
    }
    const targetReq = await assignRequestToSeller(found.id, seller, note ? String(note) : undefined);
    if (!targetReq) {
      return NextResponse.json({ success: false, error: 'Talab topilmadi' }, { status: 404 });
    }

    let telegramSent = false;
    if (seller.telegramId) {
      const msgText =
        `🤝 <b>ADMIN SIZGA YANGI XARIDOR TALABINI BIRIKTIRDI!</b>\n\n` +
        `📦 <b>Mahsulot:</b> ${escapeHtml(targetReq.productTitle || targetReq.description)}\n` +
        (targetReq.currentPrice ? `💰 <b>Bozordagi narx:</b> ${escapeHtml(targetReq.currentPrice)}\n` : '') +
        `📍 <b>Yetkazish hududi:</b> ${escapeHtml(targetReq.region)}\n` +
        `👤 <b>Xaridor:</b> ${escapeHtml(targetReq.buyerName)}${targetReq.telegramUsername ? ` (@${escapeHtml(targetReq.telegramUsername)})` : ''}\n` +
        `📞 <b>Xaridor telefoni:</b> ${escapeHtml(targetReq.buyerPhone)}\n` +
        (note ? `📝 <b>Admin izohi:</b> ${escapeHtml(note)}\n` : '') +
        `\n<i>Shartga muvofiq uygacha yetkazib berish bilan eng qulay narxni taklif qiling!</i>`;

      try {
        const tgRes = await fetch(telegramApiUrl('sendMessage'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: seller.telegramId,
            text: msgText,
            parse_mode: 'HTML',
          }),
        });
        const tgData = await tgRes.json();
        telegramSent = Boolean(tgData?.ok);
      } catch {}
    }

    return NextResponse.json({
      success: true,
      telegramSent,
      message: telegramSent
        ? `Talab «${seller.shopName}» sotuvchisiga biriktirildi va Telegram bot orqali yuborildi!`
        : `Talab «${seller.shopName}» sotuvchisiga biriktirildi (sotuvchi telefoni: ${seller.phone}).`,
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e?.message || 'Server xatoligi' }, { status: 500 });
  }
}
