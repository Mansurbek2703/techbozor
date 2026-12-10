import { NextResponse } from 'next/server';
import { claudeText, hasAnthropic } from '@/lib/anthropic';
import { parseJsonLoose } from '@/lib/llm';
import { withBreaker } from '@/lib/circuit-breaker';
import { productKey } from '@/lib/storage';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export interface SpecRow { label: string; value: string }
interface SpecsResult { brand: string; model: string; specs: SpecRow[]; source: string; sourceIsOfficial: boolean }

/** Bir xil model uchun qayta-qayta AI chaqirmaslik: 24 soatlik xotira keshi */
const g = globalThis as any;
const CACHE: Map<string, { at: number; data: SpecsResult }> = (g.__specs_cache__ ||= new Map());
const TTL = 24 * 60 * 60 * 1000;

const SYSTEM = `Sen maishiy texnika va elektronika bo‘yicha texnik mutaxassissan. Vazifa: berilgan mahsulotning TO‘LIQ va ANIQ texnik parametrlarini topish.
Qoidalar:
1. Avval mahsulot nomidan brend va aniq model indeksini ajrat (masalan "Samsung UE43CU7100UXCE", "Artel HD 276 FN"). Indeksdagi har bir belgi muhim: boshqa o‘lcham yoki avlodning ma'lumotini olma.
2. web_search bilan ishlab chiqaruvchining RASMIY saytidan aynan shu modelni qidir (samsung.com, lg.com, artelelectronics.com, mi.com, apple.com, bosch-home.com, haier.com, midea.com, gree.com, hisense.com, tcl.com, beko.com va h.k.). Imkon bo‘lsa O‘zbekiston yoki MDH uchun sahifani ol.
3. Rasmiy saytda topilmasa, O‘zbekistondagi yirik do‘konlarning kamida ikkitasida (texnomart.uz, mediapark.uz, uzum.uz, asaxiy.uz, olcha.uz, idea.uz, elmakon.uz) tekshir, qiymatlar mos kelganini ol va sourceIsOfficial=false qil.
4. Hech qachon taxmin qilma: topilmagan yoki manbalarda bir-biriga zid parametrni yozma.
5. Parametr nomlari va qiymatlari o‘zbek tilida (lotin), qisqa va o‘lchov birligi bilan (sm, kg, Vt, litr, dB, BTU, dyuym). 10–25 ta eng muhim parametr, muhimlik tartibida: asosiy ko‘rsatkich (diagonal, hajm, sig‘im, quvvat), energiya sinfi, invertor, rejim va funksiyalar, shovqin darajasi, o‘lchamlari, og‘irligi, rangi, kafolat, ishlab chiqarilgan mamlakat.
Javob faqat JSON: {"brand":"","model":"","source":"URL","sourceIsOfficial":true,"specs":[{"label":"","value":""}]}`;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (title.length < 3) return NextResponse.json({ success: false, error: 'Mahsulot nomi kerak' }, { status: 400 });
    const key = productKey(title);
    const hit = CACHE.get(key);
    if (hit && Date.now() - hit.at < TTL) return NextResponse.json({ success: true, data: hit.data, cached: true });
    if (!rateLimit('specs', request, 30, 60 * 60 * 1000)) {
      return NextResponse.json({ success: false, error: 'Juda ko‘p so‘rov. Birozdan keyin urinib ko‘ring.' }, { status: 429 });
    }
    if (!hasAnthropic()) return NextResponse.json({ success: false, error: 'AI sozlanmagan' }, { status: 503 });

    const text = await withBreaker('llm:anthropic-specs', () =>
      claudeText({
        system: SYSTEM,
        messages: [{ role: 'user', content: `Mahsulot: ${title}${body.url ? `\nDo‘kon sahifasi: ${String(body.url).slice(0, 300)}` : ''}` }],
        webSearch: { maxUses: 6 },
        effort: 'medium',
        json: true,
        maxTokens: 6000,
        timeoutMs: 90_000,
      })
    );
    const parsed = text ? parseJsonLoose<SpecsResult>(text) : null;
    const specs = Array.isArray(parsed?.specs)
      ? parsed!.specs
          .filter((s) => s && s.label && s.value)
          .slice(0, 30)
          .map((s) => ({ label: String(s.label).slice(0, 60), value: String(s.value).slice(0, 160) }))
      : [];
    if (specs.length === 0) return NextResponse.json({ success: false, error: 'Parametrlar topilmadi' }, { status: 404 });
    const data: SpecsResult = {
      brand: String(parsed?.brand || '').slice(0, 60),
      model: String(parsed?.model || '').slice(0, 80),
      source: /^https?:\/\//.test(String(parsed?.source || '')) ? String(parsed!.source).slice(0, 500) : '',
      sourceIsOfficial: Boolean(parsed?.sourceIsOfficial),
      specs,
    };
    CACHE.set(key, { at: Date.now(), data });
    if (CACHE.size > 2000) CACHE.delete(CACHE.keys().next().value as string);
    return NextResponse.json({ success: true, data });
  } catch (e) {
    console.error('[specs]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
