import { NextResponse } from 'next/server';
import { claudeText, hasAnthropic } from '@/lib/anthropic';
import { parseJsonLoose } from '@/lib/llm';
import { withBreaker } from '@/lib/circuit-breaker';
import { productKey } from '@/lib/storage';
import { rateLimit } from '@/lib/rate-limit';
import { fetchPageText } from '@/lib/page-text';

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
6. Parametr nomlari uchun imkon qadar AYNAN shu atamalardan foydalan (modellarni yonma-yon solishtirish uchun nomlar bir xil bo‘lishi shart): Brend, Model, Ekran diagonali, Ekran turi, Ekran ruxsati, Yangilanish chastotasi, Protsessor, Operativ xotira, Doimiy xotira, Asosiy kamera, Old kamera, Batareya sig‘imi, Tez quvvatlash, Operatsion tizim, SIM-kartalar, Mobil aloqa, Smart TV, Quvvat, Energiya sinfi, Umumiy hajm, Muzlatish kamerasi hajmi, Yuklash hajmi, Siqish tezligi, Sovutish maydoni, Sovutish quvvati (BTU), Inverter, Shovqin darajasi, Boshqaruv turi, Rejimlar, O‘lchamlari, Og‘irligi, Rangi, Kafolat, Ishlab chiqarilgan mamlakat. Ro‘yxatda yo‘q parametr uchun qisqa va aniq nom ber.
Javob faqat JSON: {"brand":"","model":"","source":"URL","sourceIsOfficial":true,"specs":[{"label":"","value":""}]}`;

const SYSTEM_EXTRACT = `Sen maishiy texnika va elektronika bo‘yicha texnik mutaxassissan. Senga do‘kon mahsulot sahifasining matni beriladi. Vazifa: shu matndan aynan so‘ralgan mahsulotning texnik parametrlarini ajratib olish.
Qoidalar:
1. FAQAT berilgan matnda yozilgan qiymatlarni ol. Matnda yo‘q narsani yozma, taxmin qilma, o‘z bilimingdan qo‘shma.
2. Sahifadagi boshqa mahsulotlar (o‘xshash tovarlar, tavsiyalar) ma'lumotini aralashtirma.
3. Parametr nomlari va qiymatlari o‘zbek tilida (lotin), qisqa va o‘lchov birligi bilan. Ruscha nomlarni o‘zbekchaga o‘gir (Диагональ → Diagonal, Оперативная память → Operativ xotira, Встроенная память → Doimiy xotira, Ёмкость аккумулятора → Batareya sig‘imi, Процессор → Protsessor, Мощность → Quvvat, Класс энергопотребления → Energiya sinfi, Гарантия → Kafolat, Страна производства → Ishlab chiqarilgan mamlakat).
4. 8–25 ta eng muhim parametr, muhimlik tartibida. Narx, yetkazib berish, aksiya va to‘lov shartlarini parametr sifatida yozma.
5. Matnda texnik parametrlar umuman bo‘lmasa, specs bo‘sh massiv bo‘lsin.
6. Parametr nomlari uchun imkon qadar AYNAN shu atamalardan foydalan (modellarni yonma-yon solishtirish uchun nomlar bir xil bo‘lishi shart): Brend, Model, Ekran diagonali, Ekran turi, Ekran ruxsati, Yangilanish chastotasi, Protsessor, Operativ xotira, Doimiy xotira, Asosiy kamera, Old kamera, Batareya sig‘imi, Tez quvvatlash, Operatsion tizim, SIM-kartalar, Mobil aloqa, Smart TV, Quvvat, Energiya sinfi, Umumiy hajm, Muzlatish kamerasi hajmi, Yuklash hajmi, Siqish tezligi, Sovutish maydoni, Sovutish quvvati (BTU), Inverter, Shovqin darajasi, Boshqaruv turi, Rejimlar, O‘lchamlari, Og‘irligi, Rangi, Kafolat, Ishlab chiqarilgan mamlakat. Ro‘yxatda yo‘q parametr uchun qisqa va aniq nom ber.
Javob faqat JSON: {"brand":"","model":"","specs":[{"label":"","value":""}]}`;

function cleanSpecs(parsed: SpecsResult | null): SpecRow[] {
  if (!Array.isArray(parsed?.specs)) return [];
  const seen = new Set<string>();
  return parsed!.specs
    .filter((s) => s && s.label && s.value && !/^(—|-|yo‘q|aniqlanmadi|n\/a)$/i.test(String(s.value).trim()))
    .map((s) => ({ label: String(s.label).trim().slice(0, 60), value: String(s.value).trim().slice(0, 160) }))
    .filter((s) => {
      const k = s.label.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 30);
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (title.length < 3) return NextResponse.json({ success: false, error: 'Mahsulot nomi kerak' }, { status: 400 });
    const official = body.mode === 'official';
    const pageUrl = String(body.url || '').slice(0, 500);
    const key = `${official ? 'o' : 'p'}:${productKey(title)}:${official ? '' : pageUrl}`;
    const hit = CACHE.get(key);
    if (hit && Date.now() - hit.at < TTL) return NextResponse.json({ success: true, data: hit.data, cached: true });
    if (!rateLimit('specs', request, 80, 60 * 60 * 1000)) {
      return NextResponse.json({ success: false, error: 'Juda ko‘p so‘rov. Birozdan keyin urinib ko‘ring.' }, { status: 429 });
    }
    if (!hasAnthropic()) return NextResponse.json({ success: false, error: 'AI sozlanmagan' }, { status: 503 });

    const save = (data: SpecsResult) => {
      CACHE.set(key, { at: Date.now(), data });
      if (CACHE.size > 2000) CACHE.delete(CACHE.keys().next().value as string);
      return NextResponse.json({ success: true, data });
    };

    // 1-USUL (tez va ishonchli): do'kon sahifasining o'zidan parametrlarni ajratish
    if (!official && pageUrl) {
      const page = await fetchPageText(pageUrl);
      if (page) {
        const text = await withBreaker('llm:anthropic-specs-page', () =>
          claudeText({
            system: SYSTEM_EXTRACT,
            messages: [{ role: 'user', content: `Mahsulot: ${title}\nSahifa: ${page.url}\n\nSAHIFA MATNI:\n${page.text}` }],
            json: true,
            maxTokens: 3000,
            timeoutMs: 30_000,
          })
        );
        const parsed = text ? parseJsonLoose<SpecsResult>(text) : null;
        const specs = cleanSpecs(parsed);
        if (specs.length >= 4) {
          return save({
            brand: String(parsed?.brand || '').slice(0, 60),
            model: String(parsed?.model || '').slice(0, 80),
            source: page.url,
            sourceIsOfficial: false,
            specs,
          });
        }
      }
    }

    // 2-USUL: web qidiruv orqali rasmiy brend saytidan
    const text = await withBreaker('llm:anthropic-specs', () =>
      claudeText({
        system: SYSTEM,
        messages: [{ role: 'user', content: `Mahsulot: ${title}${pageUrl ? `\nDo‘kon sahifasi: ${pageUrl}` : ''}` }],
        webSearch: { maxUses: 5 },
        effort: 'medium',
        json: true,
        maxTokens: 6000,
        timeoutMs: 75_000,
      })
    );
    const parsed = text ? parseJsonLoose<SpecsResult>(text) : null;
    const specs = cleanSpecs(parsed);
    if (specs.length === 0) return NextResponse.json({ success: false, error: 'Parametrlar topilmadi' }, { status: 404 });
    return save({
      brand: String(parsed?.brand || '').slice(0, 60),
      model: String(parsed?.model || '').slice(0, 80),
      source: /^https?:\/\//.test(String(parsed?.source || '')) ? String(parsed!.source).slice(0, 500) : '',
      sourceIsOfficial: Boolean(parsed?.sourceIsOfficial),
      specs,
    });
  } catch (e) {
    console.error('[specs]', e);
    return NextResponse.json({ success: false, error: 'Server xatoligi' }, { status: 500 });
  }
}
