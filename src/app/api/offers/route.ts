import { NextResponse } from 'next/server';
import { createOffer, getRequestById, updateOfferStatus, getOfferById } from '@/lib/storage';
import { notifyBuyerAboutNewOffer } from '@/lib/sms';
import { verifySellerRequest, getTelegramUserFromRequest, isAdmin } from '@/lib/seller-auth';
import { sendTelegramMessage, escapeHtml, getAppUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Taklifni faqat tizimga kirgan sotuvchi yuboradi; sotuvchi ma'lumotlari bazadan olinadi (tanadan emas) */
export async function POST(request: Request) {
  const auth = await verifySellerRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const seller = auth.seller!;
  try {
    const body = await request.json();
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
    if (!assignedToMe && seller.regions.length > 0 && !seller.regions.includes(reqItem.region)) {
      return NextResponse.json({ success: false, error: 'Bu talab sizning xizmat hududingizda emas' }, { status: 403 });
    }
    const img = String(body.imageUrl || '');
    const newOffer = await createOffer({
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
    });

    await notifyBuyerAboutNewOffer(newOffer, reqItem);
    if (reqItem.telegramUserId) {
      await sendTelegramMessage(
        reqItem.telegramUserId,
        `🎉 <b>Talabingizga yangi taklif!</b>\n\n📦 ${escapeHtml(newOffer.productName)}\n💰 <b>${price.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m</b>\n🏪 ${escapeHtml(seller.shopName)}`,
        { reply_markup: { inline_keyboard: [[{ text: 'Taklifni ko‘rish', web_app: { url: `${getAppUrl()}/request/${reqItem.id}` } }]] } }
      );
    }

    return NextResponse.json({ success: true, data: newOffer, message: 'Taklifingiz xaridorga yuborildi!' });
  } catch (error) {
    console.error('Error creating offer:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}

/** Taklif holatini faqat talab egasi (xaridor, imzolangan initData) yoki admin o'zgartiradi */
export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { offerId, status } = body;
    const allowed = ['viewed', 'interested', 'accepted', 'rejected'];
    if (!offerId || !allowed.includes(status)) {
      return NextResponse.json({ success: false, error: 'ID va to‘g‘ri status kiritilishi shart' }, { status: 400 });
    }
    const offer = await getOfferById(String(offerId));
    if (!offer) return NextResponse.json({ success: false, error: 'Taklif topilmadi' }, { status: 404 });
    const req = await getRequestById(offer.requestId);
    const tgUser = getTelegramUserFromRequest(request);
    const isOwner = Boolean(tgUser && req?.telegramUserId && tgUser.userId === req.telegramUserId);
    if (!isOwner && !isAdmin(request)) {
      return NextResponse.json({ success: false, error: 'Ruxsat yo‘q' }, { status: 403 });
    }
    const ok = await updateOfferStatus(offer.id, status);
    return NextResponse.json({ success: ok, message: 'Taklif holati yangilandi' });
  } catch (error) {
    console.error('Error updating offer:', error);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
