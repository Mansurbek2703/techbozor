import { NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  createPendingOffer,
  confirmPendingOffer,
  createSentOffer,
  getRequestById,
  updateOfferStatus,
  getOfferById,
  acceptOffer,
  cancelAcceptedOffer,
  sellerMatchesRequest,
  sellerHasConfirmedOffer,
  getSellerById,
  ADMIN_SELLER_ID,
} from '@/lib/storage';
import { notifyBuyerAboutNewOffer } from '@/lib/sms';
import { verifySellerRequest, getTelegramUserFromRequest, isAdmin, offerCodeHash } from '@/lib/seller-auth';
import { sendTelegramMessage, escapeHtml, getAppUrl, getAdminTelegramIds } from '@/lib/config';
import { offerForBuyer } from '@/lib/offer-privacy';
import { adminPanelButton } from '@/lib/admin-auth';
import { Offer, PurchaseRequest } from '@/types';

export const dynamic = 'force-dynamic';

const fmt = (n: number) => n.toLocaleString('uz-UZ').replace(/,/g, ' ');

/** Taklif shartlari qisqa matnda (Telegram xabarlari uchun) */
function termsLine(o: Offer): string {
  const parts: string[] = [];
  if (o.warrantyMonths != null) parts.push(`kafolat ${o.warrantyMonths} oy`);
  if (o.deliveryDays != null) parts.push(o.deliveryDays === 0 ? 'bugun yetkaziladi' : `${o.deliveryDays} kunda yetkaziladi`);
  if (o.deliveryPrice != null) parts.push(o.deliveryPrice === 0 ? 'yetkazish bepul' : `yetkazish ${fmt(o.deliveryPrice)} so‘m`);
  if (o.installmentMonths && o.installmentMonthly) parts.push(`${o.installmentMonths} oyga, oyiga ${fmt(o.installmentMonthly)} so‘m`);
  return parts.join(' · ');
}

/** Xaridorga yangi taklif xabari. Sotuvchi nomi yozilmaydi: u faqat taklif qabul qilingach ochiladi. */
async function notifyBuyer(offer: Offer, reqItem: PurchaseRequest) {
  await notifyBuyerAboutNewOffer(offer, reqItem);
  if (!reqItem.telegramUserId) return;
  const terms = termsLine(offer);
  await sendTelegramMessage(
    reqItem.telegramUserId,
    `🎉 <b>So‘rovingizga yangi taklif!</b>\n\n📦 ${escapeHtml(offerForBuyer(offer, reqItem).productName)}\n💰 <b>${fmt(offer.price)} so‘m</b>\n` +
      (terms ? `📋 ${escapeHtml(terms)}\n` : '') +
      `\nTaklif ma’qul bo‘lsa «Qabul qilaman» tugmasini bosing — shu zahoti sotuvchi nomi va raqami sizga ochiladi, sizning raqamingiz esa unga yuboriladi.`,
    { reply_markup: { inline_keyboard: [[{ text: 'Taklifni ko‘rish', web_app: { url: `${getAppUrl()}/request/${reqItem.id}` } }]] } }
  );
}

/** Admin taklifi bo'yicha voqealar barcha adminlarga (shaxsiy chatiga) yuboriladi */
async function notifyAdmins(text: string, requestId: string) {
  await Promise.allSettled(
    getAdminTelegramIds().map((id) =>
      sendTelegramMessage(id, text, {
        disable_web_page_preview: true,
        reply_markup: { inline_keyboard: [[adminPanelButton(id, { requestId })]] },
      })
    )
  );
}

const intOrUndef = (v: unknown, max: number): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Math.round(Number(String(v).replace(/[^\d.]/g, '')));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined;
};

/**
 * Taklif yuborish.
 *  - Telegram Mini App ichida (imzolangan initData shu sotuvchining Telegram akkauntiga tegishli): taklif DARHOL yuboriladi.
 *    Sotuvchi shaxsini Telegram imzosi tasdiqlaydi, shuning uchun kod so'ralmaydi (tasdiq oynasi ilovaning o'zida).
 *  - Mini App'dan tashqarida (login/parol bilan kirilgan brauzer): avvalgidek 2 bosqich — botga 6 xonali kod, keyin 'confirm'.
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
      const reqItem = await getRequestById(res.offer.requestId);
      if (reqItem) await notifyBuyer(res.offer, reqItem);
      return NextResponse.json({ success: true, data: res.offer, message: 'Taklif tasdiqlandi va xaridorga yuborildi!' });
    }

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
    if (reqItem.status === 'accepted') {
      return NextResponse.json({ success: false, error: 'Xaridor bu talab bo‘yicha boshqa taklifni tanladi.' }, { status: 409 });
    }
    if (reqItem.status !== 'active' && !assignedToMe) {
      return NextResponse.json({ success: false, error: 'Ushbu talabning muddati tugagan yoki yopilgan.' }, { status: 400 });
    }
    if (!sellerMatchesRequest(seller, reqItem)) {
      return NextResponse.json({ success: false, error: 'Bu talab sizning hududingiz yoki yo‘nalishingizga mos emas' }, { status: 403 });
    }
    if (await sellerHasConfirmedOffer(reqItem.id, seller.id)) {
      return NextResponse.json({ success: false, error: 'Siz bu talabga allaqachon taklif yuborgansiz' }, { status: 409 });
    }
    // Platformada faqat yangi mahsulot sotiladi. Eski sahifadan "Ideal" yoki "B/U" yuborilsa, u yangi deb yozib qo'yilmaydi
    if (body.condition && body.condition !== 'new') {
      return NextResponse.json({ success: false, error: 'Faqat yangi mahsulot taklif qilish mumkin' }, { status: 400 });
    }
    // Xaridor aniq tovarni tanlab bo'lgan: sotuvchi aynan shu modelni taklif qilayotganini tasdiqlashi shart
    if (reqItem.productTitle && body.exactModel !== true) {
      return NextResponse.json(
        { success: false, error: 'Xaridor aynan shu modelni so‘ragan. Aynan shu modelni taklif qilayotganingizni tasdiqlang.' },
        { status: 400 }
      );
    }
    const warrantyMonths = intOrUndef(body.warrantyMonths, 240);
    const deliveryDays = intOrUndef(body.deliveryDays, 60);
    if (warrantyMonths === undefined || deliveryDays === undefined) {
      return NextResponse.json({ success: false, error: 'Kafolat muddati va yetkazib berish muddatini kiriting' }, { status: 400 });
    }
    const installmentMonths = intOrUndef(body.installmentMonths, 60);
    const installmentMonthly = intOrUndef(body.installmentMonthly, 2_000_000_000);
    const hasInstallment = Boolean(installmentMonths && installmentMonthly);

    const img = String(body.imageUrl || '');
    const data: Omit<Offer, 'id' | 'createdAt' | 'status'> = {
      requestId: reqItem.id,
      sellerId: seller.id,
      sellerName: seller.ownerName,
      sellerShopName: seller.shopName,
      sellerPhone: seller.phone,
      sellerRegion: (seller.regions.includes(reqItem.region) ? reqItem.region : (seller.regions[0] || reqItem.region)) as Offer['sellerRegion'],
      productName: String(body.productName).slice(0, 200),
      brand: String(body.brand || '').slice(0, 80),
      model: String(body.model || '').slice(0, 120),
      price,
      condition: 'new',
      description: String(body.description || '').slice(0, 2000),
      ...(/^https:\/\//.test(img) ? { imageUrl: img.slice(0, 1000) } : {}),
      warrantyMonths,
      deliveryDays,
      deliveryPrice: intOrUndef(body.deliveryPrice, 100_000_000) ?? 0,
      ...(hasInstallment ? { installmentMonths, installmentMonthly } : {}),
      exactModel: body.exactModel === true,
    };

    // Mini App ichida: Telegram imzosi sotuvchining o'z akkauntiga tegishli bo'lsa — kod so'ralmaydi
    const tgUser = getTelegramUserFromRequest(request);
    if (tgUser && String(tgUser.userId) === String(seller.telegramId)) {
      const res = await createSentOffer(data);
      if (!res.ok || !res.offer) return NextResponse.json({ success: false, error: res.error }, { status: 409 });
      await notifyBuyer(res.offer, reqItem);
      await sendTelegramMessage(
        seller.telegramId,
        `📨 <b>Taklifingiz xaridorga yuborildi</b>\n\n📦 ${escapeHtml(res.offer.productName)}\n💰 ${fmt(price)} so‘m\n🧾 Talab: ${escapeHtml(reqItem.id)}\n\n` +
          `Xaridor qabul qilsa, sizga shu zahoti uning raqami bilan xabar keladi.`
      ).catch(() => false);
      return NextResponse.json({ success: true, data: res.offer, message: 'Taklif xaridorga yuborildi!' });
    }

    // Mini App'dan tashqarida: kod bilan tasdiqlash
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const draft = await createPendingOffer(data, offerCodeHash(seller.id, reqItem.id, code), 10);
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
 * Taklif holati.
 *  - 'accepted' (BITIM): faqat talab egasi yoki admin. Shu zahoti ikkala tomonga bir-birining raqami yuboriladi,
 *    talab boshqa sotuvchilar uchun yopiladi, xaridorga savdo kodi beriladi.
 *  - 'cancelled': bitimni bekor qilish — talab egasi, shu taklif sotuvchisi yoki admin. Talab qayta ochiladi.
 *  - 'viewed' | 'interested' | 'rejected': talab egasi yoki admin.
 */
export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { offerId, status } = body;
    const allowed = ['viewed', 'interested', 'accepted', 'rejected', 'cancelled'];
    if (!offerId || !allowed.includes(status)) {
      return NextResponse.json({ success: false, error: 'ID va to‘g‘ri status kiritilishi shart' }, { status: 400 });
    }
    const offer = await getOfferById(String(offerId));
    if (!offer || offer.status === 'pending') return NextResponse.json({ success: false, error: 'Taklif topilmadi' }, { status: 404 });
    const req = await getRequestById(offer.requestId);
    const tgUser = getTelegramUserFromRequest(request);
    const isOwner = Boolean(tgUser && req?.telegramUserId && tgUser.userId === req.telegramUserId);
    const admin = isAdmin(request);

    if (status === 'cancelled') {
      let by: 'buyer' | 'seller' | 'admin' | null = isOwner ? 'buyer' : admin ? 'admin' : null;
      if (!by && request.headers.get('x-seller-token')) {
        const s = await verifySellerRequest(request);
        if (s.ok && s.seller!.id === offer.sellerId) by = 'seller';
      }
      if (!by) return NextResponse.json({ success: false, error: 'Ruxsat yo‘q' }, { status: 403 });
      const res = await cancelAcceptedOffer(offer.id, by);
      if (!res.ok) return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      const seller = await getSellerById(offer.sellerId);
      const title = escapeHtml(offer.productName);
      if (by === 'buyer' && offer.sellerId === ADMIN_SELLER_ID) {
        await notifyAdmins(`↩️ <b>Xaridor admin taklifi bo‘yicha bitimni bekor qildi</b>\n\n📦 ${title} — ${fmt(offer.price)} so‘m\n🧾 Talab: ${escapeHtml(offer.requestId)}`, offer.requestId);
      }
      if (by !== 'seller' && seller?.telegramId) {
        await sendTelegramMessage(seller.telegramId, `↩️ <b>Xaridor bitimni bekor qildi</b>\n\n📦 ${title} — ${fmt(offer.price)} so‘m\n🧾 Talab: ${escapeHtml(offer.requestId)}`).catch(() => false);
      }
      if (by !== 'buyer' && req?.telegramUserId) {
        await sendTelegramMessage(
          req.telegramUserId,
          `↩️ <b>Sotuvchi bitimni bekor qildi</b>\n\n📦 ${title}\n🏪 ${escapeHtml(offer.sellerShopName)}\n\nSo‘rovingiz qayta ochildi, boshqa takliflardan birini tanlashingiz mumkin.`,
          { reply_markup: { inline_keyboard: [[{ text: 'Takliflarni ko‘rish', web_app: { url: `${getAppUrl()}/request/${offer.requestId}` } }]] } }
        ).catch(() => false);
      }
      return NextResponse.json({ success: true, data: res.offer, message: by === 'buyer' ? 'Bitim bekor qilindi. So‘rovingiz qayta ochildi.' : 'Bitim bekor qilindi. Talab qayta ochildi.' });
    }

    if (!isOwner && !admin) {
      return NextResponse.json({ success: false, error: 'Ruxsat yo‘q' }, { status: 403 });
    }

    if (status === 'accepted') {
      const dealCode = String(crypto.randomInt(0, 10_000)).padStart(4, '0');
      const res = await acceptOffer(offer.id, dealCode);
      if (!res.ok || !res.offer || !res.request) return NextResponse.json({ success: false, error: res.error }, { status: 400 });
      const r = res.request;
      if (!res.already) {
        const seller = await getSellerById(offer.sellerId);
        const where = `${escapeHtml(r.region)}${r.district ? `, ${escapeHtml(r.district)}` : ''}${r.deliveryAddress ? `, ${escapeHtml(r.deliveryAddress)}` : ''}`;
        const map = r.deliveryLat != null && r.deliveryLng != null ? `\n🗺 <a href="https://maps.google.com/?q=${r.deliveryLat},${r.deliveryLng}">Xaritada ko‘rish</a>` : '';
        if (seller?.telegramId) {
          await sendTelegramMessage(
            seller.telegramId,
            `✅ <b>Xaridor taklifingizni qabul qildi!</b>\n\n📦 ${escapeHtml(offer.productName)} — ${fmt(offer.price)} so‘m\n` +
              `👤 Xaridor: ${escapeHtml(r.buyerName)}\n📞 Telefon: <b>${escapeHtml(r.buyerPhone)}</b>\n📍 ${where}${map}\n\n` +
              `Iltimos, xaridor bilan tezroq bog‘laning. Tovarni topshirganda xaridordan 4 xonali savdo kodini so‘rang va kabinetga kiriting.`,
            { disable_web_page_preview: true, reply_markup: { inline_keyboard: [[{ text: 'Sotuvchi kabineti', web_app: { url: `${getAppUrl()}/seller/dashboard` } }]] } }
          ).catch(() => false);
        }
        if (offer.sellerId === ADMIN_SELLER_ID) {
          // Admin taklifi: sotuvchi yozuvi yo'q, shuning uchun xaridor ma'lumoti adminlarga yuboriladi
          await notifyAdmins(
            `✅ <b>Xaridor admin taklifini qabul qildi!</b>\n\n📦 ${escapeHtml(offer.productName)} — ${fmt(offer.price)} so‘m\n` +
              `👤 Xaridor: ${escapeHtml(r.buyerName)}\n📞 Telefon: <b>${escapeHtml(r.buyerPhone)}</b>\n📍 ${where}${map}\n🧾 Talab: ${escapeHtml(r.id)}\n\n` +
              `Iltimos, xaridor bilan tezroq bog‘laning.`,
            r.id
          );
        }
        if (r.telegramUserId) {
          await sendTelegramMessage(
            r.telegramUserId,
            `🤝 <b>Taklifni qabul qildingiz</b>\n\n📦 ${escapeHtml(offer.productName)} — ${fmt(offer.price)} so‘m\n` +
              `🏪 ${escapeHtml(offer.sellerShopName)}\n📞 Sotuvchi: <b>${escapeHtml(offer.sellerPhone)}</b>\n\n` +
              `🔑 Savdo kodingiz: <b>${dealCode}</b>\nBu kodni sotuvchiga faqat tovarni qo‘lingizga olganingizda ayting.`,
            { reply_markup: { inline_keyboard: [[{ text: 'So‘rovni ochish', web_app: { url: `${getAppUrl()}/request/${r.id}` } }]] } }
          ).catch(() => false);
        }
      }
      return NextResponse.json({ success: true, data: res.offer, message: 'Taklif qabul qilindi. Sotuvchi nomi va raqami ochildi.' });
    }

    const ok = await updateOfferStatus(offer.id, status);
    return NextResponse.json({ success: ok, message: 'Taklif holati yangilandi' });
  } catch (error) {
    console.error('Error updating offer:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
