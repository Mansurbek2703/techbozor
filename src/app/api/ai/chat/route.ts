import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { llmComplete, getOpenAIKey, getOpenAIModel, LlmMessage } from '@/lib/llm';
import { withBreaker } from '@/lib/circuit-breaker';
import { claudeText, hasAnthropic, getAnthropicModel } from '@/lib/anthropic';
import { ALLOWED_DOMAINS } from '@/lib/serpapi';

/** Web qidiruv faqat O'zbekiston do'konlari va rasmiy brend saytlarida */
const UZ_SEARCH_DOMAINS = Array.from(
  new Set([
    ...ALLOWED_DOMAINS.filter((d) => d.endsWith('.uz')),
    'samsung.com', 'lg.com', 'artelgroup.com', 'mi.com', 'haier.com', 'midea.com', 'gree.com', 'bosch-home.com', 'beko.com',
  ])
).slice(0, 60);

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!rateLimit('chat', request, 40, 60 * 60 * 1000)) {
    return NextResponse.json({ success: false, error: 'Juda ko‘p so‘rov. Birozdan keyin urinib ko‘ring.' }, { status: 429 });
  }
  try {
    const body = await request.json();
    const userMessage = (body.message || body.prompt || '').trim();
    const history = Array.isArray(body.history) ? body.history : [];
    const region = body.region || 'Toshkent shahri';
    const activeQuery = body.activeQuery || '';

    if (!userMessage) {
      return NextResponse.json({
        success: false,
        error: 'Iltimos, xabaringizni yozing.'
      }, { status: 400 });
    }

    const systemPrompt =
`Siz "Arzon oling" platformasining aqlli xarid maslahatchisisiz (jonli web qidiruv bilan). Faqat O‘ZBEKISTON bozori bilan ishlaysiz.

QOIDALAR:
1. Har qanday savolga samimiy va aniq javob bering. Umumiy istak bo‘lsa ("noutbuk olmoqchiman") avval 2–3 ta aniqlashtiruvchi savol bering (maqsad, o‘lcham/quvvat, budjet).
2. FAQAT O‘ZBEKISTON do‘konlari: uzum.uz, texnomart.uz, mediapark.uz, beemarket.uz, elmakon.uz, idea.uz, goodzone.uz, asaxiy.uz, olcha.uz, alifshop.uz, ishonch.uz, market.yandex.uz, artel.uz va boshqa .uz do‘konlar. Rossiya, Qozog‘iston, Amazon, AliExpress va boshqa xorijiy bozorlarni TAVSIYA QILMANG va solishtirmang.
3. Mahsulot, narx yoki solishtirish so‘ralsa web_search bilan real ma'lumot toping: nomi, narxi (so‘mda), do‘kon, asosiy xususiyatlar va bosiladigan havola [Do‘kon – ko‘rish](URL).
4. Texnik xususiyatlarni imkon qadar ishlab chiqaruvchining rasmiy saytidan tekshiring.
5. Ikki model solishtirilsa — jadval ko‘rinishida xususiyatlar bo‘yicha yonma-yon solishtiring va xolis xulosa bering.
6. Yakunda "Mening tavsiyam" bo‘limi. Agar foydalanuvchi narxni qimmat deb bilsa, ilovadagi «Yanada arzonroq olish» tugmasini eslating — sotuvchilar 14 soat ichida taklif yuboradi.
7. Foydalanuvchi hududi: "${region}".${activeQuery ? ` Joriy qidiruv: "${activeQuery}".` : ''}
8. O‘zbek tilida (lotin), tartibli ro‘yxatlar bilan yozing. Hech qachon o‘ylab topilgan narx yoki havola bermang.`;

    const chatHistory: LlmMessage[] = [];
    history.slice(-8).forEach((item: any) => {
      const role = item.role === 'model' || item.role === 'assistant' ? 'assistant' : 'user';
      if (item.content && typeof item.content === 'string') {
        chatHistory.push({ role, content: item.content });
      }
    });

    // 1-USUL: Anthropic Claude + jonli web qidiruv (asosiy dvigatel), faqat O'zbekiston domenlari
    if (hasAnthropic()) {
      const msgs: Array<{ role: 'user' | 'assistant'; content: string }> = chatHistory
        .filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
      while (msgs.length && msgs[0].role !== 'user') msgs.shift();
      msgs.push({ role: 'user', content: userMessage });
      const claudeReply = await withBreaker('llm:anthropic-websearch', () =>
        claudeText({
          system: systemPrompt,
          messages: msgs,
          webSearch: { maxUses: 4, allowedDomains: UZ_SEARCH_DOMAINS },
          maxTokens: 6000,
          timeoutMs: 60_000,
        })
      );
      if (claudeReply) {
        return NextResponse.json({ success: true, reply: claudeReply, provider: `${getAnthropicModel()}-web-search` });
      }
    }

    // 2-USUL (zaxira): OpenAI Responses API + jonli web qidiruv. Circuit breaker bilan.
    const openAiKey = getOpenAIKey();
    if (openAiKey) {
      const webReply = await withBreaker('llm:openai-websearch', async () => {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 45_000);
        try {
          const respRes = await fetch('https://api.openai.com/v1/responses', {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${openAiKey}`,
            },
            body: JSON.stringify({
              model: getOpenAIModel(),
              tools: [
                {
                  type: 'web_search_preview',
                  user_location: {
                    type: 'approximate',
                    country: 'UZ',
                    city: String(region).replace(/\s*(shahri|viloyati)/gi, '').trim() || 'Tashkent',
                  },
                },
              ],
              input: [
                { role: 'developer', content: systemPrompt },
                ...chatHistory,
                { role: 'user', content: userMessage },
              ],
            }),
          });
          if (!respRes.ok) {
            throw new Error(`HTTP ${respRes.status}: ${(await respRes.text()).slice(0, 160)}`);
          }
          const respJson = await respRes.json();
          const outputArr: any[] = Array.isArray(respJson.output) ? respJson.output : [];
          const replyText = outputArr
            .filter((o) => o.type === 'message')
            .flatMap((o) => o.content || [])
            .filter((c) => c.type === 'output_text' && c.text)
            .map((c) => c.text)
            .join('\n')
            .trim();
          return replyText || null;
        } finally {
          clearTimeout(tid);
        }
      });

      if (webReply) {
        return NextResponse.json({
          success: true,
          reply: webReply,
          provider: `${getOpenAIModel()}-web-search`,
        });
      }
    }

    // 3-USUL: Web qidiruvsiz LLM zanjiri (Claude -> OpenAI -> Gemini).
    // Bu rejimda modelda jonli internet yo'q — narx/link o'ylab topmasligi uchun qat'iy ko'rsatma beramiz.
    const offlineNote =
      '\n\nMUHIM: Hozir sizda jonli internet qidiruvi YO‘Q. Aniq narx, mavjudlik yoki havola (URL) o‘ylab topmang. ' +
      'Narx so‘ralsa, umumiy maslahat bering va foydalanuvchiga aniq narxlarni ilovadagi qidiruv natijalaridan ko‘rishni ayting.';
    const chained = await llmComplete({
      messages: [
        { role: 'system', content: systemPrompt + offlineNote },
        ...chatHistory,
        { role: 'user', content: userMessage },
      ],
      temperature: 0.6,
      maxTokens: 900,
      timeoutMs: 25_000,
    });
    if (chained) {
      return NextResponse.json({
        success: true,
        reply: chained.text,
        provider: chained.provider,
      });
    }

    // Fallback natural response
    // 4-USUL: Deterministik fallback — barcha AI provayderlar ishlamayapti. Foydalanuvchiga ochiq aytamiz.
    return NextResponse.json({
      success: true,
      provider: 'deterministic-fallback',
      degraded: true,
      reply:
        `AI maslahatchi hozir vaqtincha javob bera olmayapti. ` +
        `Shu orada ilovadagi qidiruv orqali ${region} bo‘yicha do‘konlardagi real narxlarni ko‘rishingiz ` +
        `yoki mahsulot sahifasidagi **«Yanada arzonroq olish ⚡»** tugmasi orqali talab qoldirishingiz mumkin. ` +
        `Birozdan so‘ng qayta urinib ko‘ring.`,
    });

  } catch (error: any) {
    console.error('Chat API Error:', error);
    return NextResponse.json({
      success: false,
      error: 'Xatolik yuz berdi: ' + (error?.message || '')
    }, { status: 500 });
  }
}
