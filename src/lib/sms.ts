import { PurchaseRequest, Offer } from '@/types';
import { addSMSLog, getMatchingSellersForRequest } from './storage';
import { sendTelegramMessage, escapeHtml, getAppUrl } from './config';

export const APP_BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://savdo.mcode.uz';

/**
 * Yangi talab faqat MOS sotuvchilarga Telegram bot orqali yuboriladi:
 *   1. Sotuvchi bloklanmagan
 *   2. Viloyat (va sotuvchi tuman tanlagan bo'lsa — tuman) mos
 *   3. Sotuvchining yo'nalishlaridan biri talabga mos (masalan faqat gaz plita bilan ishlovchiga televizor talabi bormaydi)
 * Xaridor telefoni bu xabarda KO'RSATILMAYDI — u faqat xaridor taklifni qabul qilgach ochiladi.
 */
export async function notifySellersAboutNewRequest(request: PurchaseRequest): Promise<{ notifiedCount: number; sellers: string[] }> {
  const matchingSellers = await getMatchingSellersForRequest(request);
  const notifiedNames: string[] = [];
  const link = `${getAppUrl()}/seller/dashboard?req=${encodeURIComponent(request.id)}`;
  const text =
    `🆕 <b>Sizga mos yangi talab (${escapeHtml(request.id)})</b>\n\n` +
    `📦 <b>${escapeHtml(request.productTitle || request.description)}</b>\n` +
    (request.currentPrice ? `💰 Do‘kondagi narx: ${escapeHtml(request.currentPrice)}\n` : '') +
    `📍 ${escapeHtml(request.region)}${request.district ? `, ${escapeHtml(request.district)}` : ''}\n` +
    `⏳ Talab 14 soat amal qiladi.\n\nArzonroq taklifingiz bo‘lsa, kabinet orqali yuboring.`;

  await Promise.allSettled(
    matchingSellers.map(async (seller) => {
      if (!seller.telegramId) return;
      const ok = await sendTelegramMessage(seller.telegramId, text, {
        reply_markup: { inline_keyboard: [[{ text: '💬 Taklif yuborish', web_app: { url: link } }]] },
      });
      if (ok) notifiedNames.push(seller.shopName || seller.ownerName);
    })
  );

  return { notifiedCount: notifiedNames.length, sellers: notifiedNames };
}

/**
 * Sotuvchi taklif yuborganda xaridorga SMS yuborish:
 * «Sizning talabingizga yangi taklif: Samsung Smart TV — 4 800 000 so‘m. Batafsil: [havola]»
 */
export async function notifyBuyerAboutNewOffer(offer: Offer, request: PurchaseRequest): Promise<void> {
  const priceFormatted = offer.price.toLocaleString('uz-UZ') + ' so‘m';
  const link = `${APP_BASE_URL}/request/${request.id}`;
  
  const smsText = `Sizning talabingizga yangi taklif: ${offer.productName} — ${priceFormatted}. Sotuvchi: ${offer.sellerShopName}. Batafsil ko‘rish: ${link}`;

  await addSMSLog({
    recipientPhone: request.buyerPhone,
    recipientType: 'buyer',
    recipientName: request.buyerName,
    message: smsText,
    status: 'delivered',
    costSoM: 65,
    relatedRequestId: request.id,
    relatedOfferId: offer.id,
  });
}
