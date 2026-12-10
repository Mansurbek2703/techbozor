import { NextResponse } from 'next/server';
import { llmComplete, getOpenAIKey, getOpenAIModel, LlmMessage } from '@/lib/llm';
import { withBreaker } from '@/lib/circuit-breaker';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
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
`Siz "Iqtisodchi" platformasining o'ta aqlli, erkin va jonli internet qidiruviga ega sun'iy intellekt maslahatchisisiz (jonli web qidiruv bilan).

ASOSIY QOIDALAR VA QOBILIYATLAR:
1. ERKIN VA BILIMDON AI: Har qanday savolga (salomlashish, "sen kimsan", taqqoslash, maslahat, hisob-kitob) ochiq va samimiy javob bering.
2. AQLLI ANIQLASHTIRISH (CLARIFICATION): Agar foydalanuvchi umumiy xarid istagini bildirsa (masalan: "men qo'lqop sotib olmoqchiman", "noutbuk olmoqchiman"), avval aniq va tartibli aniqlashtiruvchi savollar bering (masalan: 1. Turi / maqsadi, 2. Kim uchun / o'lchami, 3. Budjet).
3. 40 TA PLATFORMALI MULTI-BOZOR TAHLILI (TOP 10 USTUVOR):
   - O'zbekiston (16): uzum.uz, wildberries.uz, zoodmall.uz, sello.uz, asaxiy.uz, olcha.uz, texnomart.uz, mediapark.uz, alifshop.uz, olx.uz, glotr.uz, tovar.uz, kmall.uz, sierra.uz, korzinka.uz, makromarket.uz.
   - MDH va qo'shni davlatlar (10): ozon.ru, market.yandex.ru, kaspi.kz, rozetka.com.ua, prom.ua, trendyol.com, hepsiburada.com, allegro.pl, kaufland.de, jumia.com.
   - Global gigantlar (14): amazon.com, ebay.com, walmart.com, aliexpress.com, alibaba.com, taobao.com, jd.com, temu.com, shein.com, etsy.com, mercadolibre.com, shopee.com, lazada.com, rakuten.com.
   - Foydalanuvchi mahsulot/narx/solishtirish so'rasa, ALBATTA web_search orqali O'zbekiston va kerak bo'lsa TOP 10 (Uzum, Wildberries, Ozon, Kaspi, Amazon, AliExpress, Alibaba, Temu, Trendyol, eBay) bozorlaridan real ma'lumot toping!
   - Har bir mahsulot uchun imkon qadar: nomi, brendi, joriy va eski narxi (valyutasi bilan), reyting/sharhlar soni, mavjudligi, sotuvchi, bozor/mamlakati, asosiy texnik xususiyatlari, 7/30/90 kunlik narx dinamikasi (agar ma'lum bo'lsa) va bosiladigan Markdown havolasi [Do'kon nomi – xarid qilish](URL) ni bering.
   - Yakunda o'z xolis tavsiyangizni (Mening tavsiyam) qo'shing.
4. HUDUDIY KONTEKST: Foydalanuvchining tanlangan hududi: "${region}". Yetkazib berish shartlarida shu hududni inobatga oling.
${activeQuery ? `5. JORIY QIDIRUV MAVZUSI: Foydalanuvchi hozirda "${activeQuery}" bo'yicha qidiruvda turibdi.` : ''}
6. TIL VA USLUB: Javoblarni chiroyli o'zbek tilida (lotin alifbosida), tartibli ro'yxatlar bilan yozing. Hech qachon yolg'on yoki o'ylab topilgan narx/link bermang!`;

    const chatHistory: LlmMessage[] = [];
    history.slice(-8).forEach((item: any) => {
      const role = item.role === 'model' || item.role === 'assistant' ? 'assistant' : 'user';
      if (item.content && typeof item.content === 'string') {
        chatHistory.push({ role, content: item.content });
      }
    });

    // 1-USUL: OpenAI Responses API + jonli web qidiruv (asosiy dvigatel). Circuit breaker bilan.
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

    // 2-USUL: Web qidiruvsiz LLM zanjiri (OpenAI -> Claude -> Gemini).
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
    // 3-USUL: Deterministik fallback — barcha AI provayderlar ishlamayapti. Foydalanuvchiga ochiq aytamiz.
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
