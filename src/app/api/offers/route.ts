import { NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  createPendingOffer,
  confirmPendingOffer,
  getRequestById,
  updateOfferStatus,
  getOfferById,
  acceptOffer,
  sellerMatchesRequest,
  sellerHasConfirmedOffer,
  getSellerById,
} from '@/lib/storage';
import { notifyBuyerAboutNewOffer } from '@/lib/sms';
import { verifySellerRequest, getTelegramUserFromRequest, isAdmin, offerCodeHash } from '@/lib/seller-auth';
import { sendTelegramMessage, escapeHtml, getAppUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';

const fmt = (n: number) => n.toLocaleString('uz-UZ').replace(/,/g, ' ');

/**
 * Taklif ikki bosqichda yuboriladi (aldov va noto'g'ri takliflarni kamaytirish uchun):
 *   1) action 'create'  — taklif qoralama sifatida saqlanadi va sotuvchining Telegram botiga 6 xonali kod yuboriladi
 *   2) action 'confirm' — sotuvchi kodni kiritadi; shundan keyingina taklif xaridorga yetadi
 * Sotuvchi ma'lumotlari bazadan olinadi (so'rov tanasidan emas).
 */
export async function POST(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const seller = auth.seller!;
  try {
    const body = await request.json();

    if (body.action === 'confirm') {
      const offerId = String(body.offerId || '');
      const code = String(body.code || '').replace(/\D/g, '');
      if (!offerId || code.length !== 6) {
        return NextResponse.json({ success: false, error: '6 xonali kodni kiriting' }, { status: 400 });
      }
      const pending = await getOfferById(offerId);
      if (!pending || pending.sellerId !== seller.id) {
        return NextResponse.json({ success: false, error: 'Taklif topilmadi' }, { status: 404 });
      }
      const res = await confirmPendingOffer(offerId, seller.id, offerCodeHash(seller.id, pending.requestId, code));
      if (!res.ok || !res.offer) return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      const confirmed = res.offer;

      const reqItem = await getRequestById(confirmed.requestId);
      if (reqItem) {
        await notifyBuyerAboutNewOffer(confirmed, reqItem);
        if (reqItem.telegramUserId) {
          await sendTelegramMessage(
            reqItem.telegramUserId,
            `🎉 <b>Talabingizga yangi taklif!</b>\n\n📦 ${escapeHtml(confirmed.productName)}\n💰 <b>${fmt(confirmed.price)} so‘m</b>\n🏪 ${escapeHtml(seller.shopName)}\n\n` +
              `Taklif ma’qul bo‘lsa «Qabul qilish» tugmasini bosing — shundan keyin sotuvchi siz bilan bog‘lanadi.`,
            { reply_markup: { inline_keyboard: [[{ text: 'Taklifni ko‘rish', web_app: { url: `${getAppUrl()}/request/${reqItem.id}` } }]] } }
          );
        }
      }
      return NextResponse.json({ success: true, data: confirmed, message: 'Taklif tasdiqlandi va xaridorga yuborildi!' });
    }

    // 1-bosqich: qoralama + kod
    if (!seller.telegramId) {
      return NextResponse.json(
        { success: false, error: 'Taklif yuborish uchun akkauntingiz Telegram botga ulangan bo‘lishi kerak (@arzonoling_bot).' },
        { status: 400 }
      );
    }
    const price = Math.round(Number(String(body.price ?? '').replace(/[^\d.]/g, '')));
    if (!body.requestId || !body.productName || !price || price < 1000) {
      return NextResponse.json({ success: false, error: 'Taklif ma’lumotlari to‘liq emas' }, { status: 400 });
    }
    const reqItem = await getRequestById(String(body.requestId));
    if (!reqItem) {
      return NextResponse.json({ success: false, error: 'Bunday talab topilmadi' }, { status: 404 });
    }
    const assignedToMe = reqItem.assignedSellerId === seller.id;
    if (reqItem.status !== 'active' && !assignedToMe) {
      return NextResponse.json({ success: false, error: 'Ushbu talabning muddati tugagan yoki yopilgan.' }, { status: 400 });
    }
    if (!sellerMatchesRequest(seller, reqItem)) {
      return NextResponse.json({ success: false, error: 'Bu talab sizning hududingiz yoki yo‘nalishingizga mos emas' }, { status: 403 });
    }
    if (await sellerHasConfirmedOffer(reqItem.id, seller.id)) {
      return NextResponse.json({ success: false, error: 'Siz bu talabga allaqachon taklif yuborgansiz' }, { status: 409 });
    }

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const img = String(body.imageUrl || '');
    const draft = await createPendingOffer(
      {
        requestId: reqItem.id,
        sellerId: seller.id,
        sellerName: seller.ownerName,
        sellerShopName: seller.shopName,
        sellerPhone: seller.phone,
        sellerRegion: seller.regions.includes(reqItem.region) ? reqItem.region : (seller.regions[0] || reqItem.region),
        productName: String(body.productName).slice(0, 200),
        brand: String(body.brand || '').slice(0, 80),
        model: String(body.model || '').slice(0, 120),
        price,
        condition: ['new', 'ideal', 'used'].includes(body.condition) ? body.condition : 'new',
        description: String(body.description || '').slice(0, 2000),
        ...(/^https:\/\//.test(img) ? { imageUrl: img.slice(0, 1000) } : {}),
      },
      offerCodeHash(seller.id, reqItem.id, code),
      10
    );

    const sent = await sendTelegramMessage(
      seller.telegramId,
      `🔐 <b>Taklifni tasdiqlash kodi: <code>${code}</code></b>\n\n` +
        `📦 ${escapeHtml(draft.productName)}\n💰 ${fmt(price)} so‘m\n🧾 Talab: ${escapeHtml(reqItem.id)}\n\n` +
        `Kod 10 daqiqa amal qiladi. Agar bu taklifni siz yubormagan bo‘lsangiz, kodni hech kimga bermang.`
    );
    if (!sent) {
      return NextResponse.json(
        { success: false, error: 'Telegram botga kod yuborib bo‘lmadi. Botni bloklamaganingizni tekshiring va /start bosing.' },
        { status: 502 }
      );
    }
    return NextResponse.json({
      success: true,
      needsCode: true,
      data: { offerId: draft.id },
      message: 'Telegram botingizga 6 xonali kod yuborildi. Kodni kiritib taklifni tasdiqlang.',
    });
  } catch (error) {
    console.error('Error creating offer:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}

/**
 * Taklif holatini faqat talab egasi (xaridor, imzolangan initData) yoki admin o'zgartiradi.
 * 'accepted' — xaridor taklifni ko'rib chiqish uchun qabul qildi: sotuvchiga xaridor raqami yuboriladi.
 */
export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { offerId, status } = body;
    const allowed = ['viewed', 'interested', 'accepted', 'rejected'];
    if (!offerId || !allowed.includes(status)) {
      return NextResponse.json({ success: false, error: 'ID va to‘g‘ri status kiritilishi shart' }, { status: 400 });
    }
    const offer = await getOfferById(String(offerId));
    if (!offer || offer.status === 'pending') return NextResponse.json({ success: false, error: 'Taklif topilmadi' }, { status: 404 });
    const req = await getRequestById(offer.requestId);
    const tgUser = getTelegramUserFromRequest(request);
    const isOwner = Boolean(tgUser && req?.telegramUserId && tgUser.userId === req.telegramUserId);
    if (!isOwner && !isAdmin(request)) {
      return NextResponse.json({ success: false, error: 'Ruxsat yo‘q' }, { status: 403 });
    }

    if (status === 'accepted') {
      const wasAccepted = offer.status === 'accepted';
      const accepted = await acceptOffer(offer.id);
      if (!accepted) return NextResponse.json({ success: false, error: 'Taklif topilmadi' }, { status: 404 });
      if (!wasAccepted && req) {
        const seller = await getSellerById(offer.sellerId);
        if (seller?.telegramId) {
          await sendTelegramMessage(
            seller.telegramId,
            `✅ <b>Xaridor taklifingizni qabul qildi!</b>\n\n📦 ${escapeHtml(offer.productName)} — ${fmt(offer.price)} so‘m\n` +
              `👤 Xaridor: ${escapeHtml(req.buyerName)}\n📞 Telefon: <b>${escapeHtml(req.buyerPhone)}</b>\n` +
              `📍 ${escapeHtml(req.region)}${req.district ? `, ${escapeHtml(req.district)}` : ''}\n\nIltimos, xaridor bilan tezroq bog‘laning.`,
            { reply_markup: { inline_keyboard: [[{ text: 'Sotuvchi kabineti', web_app: { url: `${getAppUrl()}/seller/dashboard` } }]] } }
          );
        }
      }
      return NextResponse.json({ success: true, data: accepted, message: 'Taklif qabul qilindi. Sotuvchi siz bilan bog‘lanadi.' });
    }

    const ok = await updateOfferStatus(offer.id, status);
    return NextResponse.json({ success: ok, message: 'Taklif holati yangilandi' });
  } catch (error) {
    console.error('Error updating offer:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
