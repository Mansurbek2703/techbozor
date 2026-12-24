import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { claimUnansweredRequests, claimDealFollowups, getExtraAdminChatIds, getOfferById } from '@/lib/storage';
import { adminPanelButton } from '@/lib/admin-auth';
import { getBotToken, hasBotToken, getAdminTelegramIds, sendTelegramMessage, escapeHtml, getAppUrl } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Davriy ishlar kaliti: bot jarayoni ham shu tokendan bir xil kalitni hisoblaydi (kalit hech qayerga yozilmaydi) */
function cronKey(): string {
  return crypto.createHmac('sha256', 'arzon-oling-cron-v1').update(getBotToken()).digest('hex');
}

/**
 * Bot jarayoni har 5 daqiqada chaqiradi (faqat ichki tarmoqdan, kalit bilan):
 *  1) 2 soat ichida bitta ham taklif olmagan talab haqida adminlarga xabar (har talab uchun bir marta);
 *  2) bitimdan 2 kun o'tib, savdo hali tasdiqlanmagan bo'lsa — xaridorga "Tovarni oldingizmi?" so'rovi (bir marta).
 */
export async function POST(request: Request) {
  const given = request.headers.get('x-cron-key') || '';
  if (!hasBotToken() || given.length !== 64) return NextResponse.json({ success: false }, { status: 403 });
  const a = Buffer.from(given, 'hex');
  const b = Buffer.from(cronKey(), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return NextResponse.json({ success: false }, { status: 403 });

  try {
    const [unanswered, followups] = await Promise.all([claimUnansweredRequests(120), claimDealFollowups(48)]);

    if (unanswered.length) {
      const adminIds = Array.from(new Set([...getAdminTelegramIds(), ...(await getExtraAdminChatIds())]));
      for (const r of unanswered) {
        const text =
          `⚠️ <b>2 soatdan beri taklifsiz talab (${escapeHtml(r.id)})</b>\n\n📦 ${escapeHtml(r.productTitle || r.description)}\n` +
          (r.currentPrice ? `💰 Do‘kondagi narx: ${escapeHtml(r.currentPrice)}\n` : '') +
          `📍 ${escapeHtml(r.region)}${r.district ? `, ${escapeHtml(r.district)}` : ''}\n` +
          `👤 ${escapeHtml(r.buyerName)} · 📞 ${escapeHtml(r.buyerPhone)}\n\nSotuvchi topib, taklif yuboring yoki talabni sotuvchiga biriktiring.`;
        await Promise.allSettled(
          adminIds.map((id) => sendTelegramMessage(id, text, { reply_markup: { inline_keyboard: [[adminPanelButton(id, { requestId: r.id })]] } }))
        );
      }
    }

    for (const r of followups) {
      const offer = r.acceptedOfferId ? await getOfferById(r.acceptedOfferId) : null;
      await sendTelegramMessage(
        r.telegramUserId as string,
        `📦 <b>Tovarni oldingizmi?</b>\n\n${escapeHtml(r.productTitle || r.description)}` +
          (offer ? `\n🏪 ${escapeHtml(offer.sellerShopName)}` : '') +
          `\n\nIltimos, savdo bo‘lgan yoki bo‘lmaganini belgilang va sotuvchini baholang. Bu boshqa xaridorlarga yordam beradi.`,
        { reply_markup: { inline_keyboard: [[{ text: 'Javob berish', web_app: { url: `${getAppUrl()}/request/${r.id}` } }]] } }
      ).catch(() => false);
    }

    return NextResponse.json({ success: true, unanswered: unanswered.length, followups: followups.length });
  } catch (e) {
    console.error('[cron/tick]', e);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
