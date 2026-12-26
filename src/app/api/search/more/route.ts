import { NextResponse } from 'next/server';
import { claudeText, hasAnthropic } from '@/lib/anthropic';
import { parseJsonLoose } from '@/lib/llm';
import { withBreaker } from '@/lib/circuit-breaker';
import { rateLimit } from '@/lib/rate-limit';
import { generateUniqueId, type SerpProductItem } from '@/lib/serpapi';
import { classifyTitle, correctQuery, getAppliance, isCarVersion, parseQueryType, typeAccepts } from '@/lib/appliances';
import { extractBudget } from '@/lib/search-quality';
import { badOfferLink } from '@/lib/offer-link';
import { RELIABILITY_RULES } from '@/lib/uz-market';

export const dynamic = 'force-dynamic';

/**
 * Qo'shimcha manbalar: sahifalari JavaScript bilan chiziladigan do'konlar (to'g'ridan-to'g'ri o'qib bo'lmaydi).
 * Ular Claude web qidiruvi orqali tekshiriladi. Natija asosiy qidiruvdan keyin fon rejimida qo'shiladi.
 */
const EXTRA_STORES: Record<string, string> = {
  'texnomart.uz': 'Texnomart',
  'mediapark.uz': 'Mediapark',
  'uzum.uz': 'Uzum Market',
  'idea.uz': 'Idea',
  'market.beeline.uz': 'BeeMarket',
  'beemarket.uz': 'BeeMarket',
  'market.yandex.uz': 'Yandex Market',
  'elmakon.uz': 'Elmakon',
  'maxcom.uz': 'Maxcom',
  'radius.uz': 'Radius',
  'creditasia.uz': 'Credit Asia',
};

const g = globalThis as any;
const CACHE: Map<string, { at: number; items: SerpProductItem[] }> = (g.__search_more_cache__ ||= new Map());
const TTL = 30 * 60 * 1000;

const SYSTEM = `Sen O‘zbekiston onlayn do‘konlaridan narx topuvchi yordamchisan. Vazifa: berilgan so‘rov bo‘yicha ko‘rsatilgan do‘konlarda HOZIR sotuvda turgan mahsulot takliflarini web_search orqali topish.
Qoidalar:
1. Har bir do‘konni alohida tekshir (masalan "site:texnomart.uz <so‘rov>"), bitta do‘kon bilan cheklanma. Kamida 3 xil do‘kondan natija olishga harakat qil.
2. Faqat aynan mahsulot sahifasi yoki katalog natijasida narxi so‘mda ANIQ ko‘ringan takliflarni ol. Narxi ko‘rinmagan, "narxini so‘rang" yoki aksessuar (chexol, pult, kabel, kronshteyn) bo‘lgan natijalarni tashlab ket.
3. "title" — sahifadagi to‘liq mahsulot nomi (brend va model bilan). "price" — faqat raqam, so‘mda, naqd narx (oylik to‘lov emas). "url" — AYNAN SHU MAHSULOTNING o‘z sahifasi manzili (qidiruv natijasidagi mahsulot havolasi). Katalog yoki toifa sahifasi manzilini bir nechta mahsulotga yozma: mahsulotning o‘z havolasi topilmasa, shu do‘konda mahsulot nomi bilan yana bir marta qidirib top. Baribir topilmasa, "url" ga katalog sahifasini yoz va "listing": true qo‘sh.
4. Eng ko‘pi bilan 14 ta taklif, turli do‘kon va brendlardan.
${RELIABILITY_RULES}
Javob faqat JSON: {"items":[{"title":"","price":0,"store":"","url":"","listing":false}]}`;

function storeFor(url: string): { name: string; href: string } | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    const h = u.hostname.toLowerCase();
    const domain = Object.keys(EXTRA_STORES).find((d) => h === d || h.endsWith(`.${d}`));
    return domain ? { name: EXTRA_STORES[domain], href: u.toString() } : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    // Byudjet do'konlarga yuborilmaydi: takliflar topilgandan keyin narx bo'yicha saralanadi
    const budget = extractBudget(String(body.query || '').replace(/\s+/g, ' ').trim().slice(0, 120));
    const query = correctQuery(budget.query).query;
    const affordable = (list: SerpProductItem[]) => (budget.maxSom ? list.filter((i) => Number(i.priceNumber) <= budget.maxSom!) : list);
    const asked = parseQueryType(query);
    // Tur so'zi yozilmagan bo'lsa ("rb37a5200") asosiy qidiruv aniqlagan tur ishlatiladi
    const wanted = asked.accessory ? null : asked.type || getAppliance(String(body.appliance || ''));
    const region = String(body.region || '').slice(0, 40);
    if (query.length < 2) return NextResponse.json({ success: false, items: [] }, { status: 400 });
    const key = query.toLowerCase();
    const hit = CACHE.get(key);
    if (hit && Date.now() - hit.at < TTL) return NextResponse.json({ success: true, items: affordable(hit.items), cached: true });
    if (!hasAnthropic()) return NextResponse.json({ success: false, items: [] }, { status: 503 });
    if (!rateLimit('search-more', request, 25, 60 * 60 * 1000)) return NextResponse.json({ success: false, items: [] }, { status: 429 });

    const text = await withBreaker('llm:anthropic-search-more', () =>
      claudeText({
        system: SYSTEM,
        messages: [{ role: 'user', content: `So‘rov: ${query}\nDo‘konlar: ${Array.from(new Set(Object.keys(EXTRA_STORES))).join(', ')}` }],
        webSearch: { maxUses: 6, allowedDomains: Object.keys(EXTRA_STORES) },
        effort: 'low',
        json: true,
        maxTokens: 5000,
        timeoutMs: 80_000,
      })
    );
    const parsed = text ? parseJsonLoose<{ items?: Array<{ title?: string; price?: number | string; url?: string; listing?: boolean }> }>(text) : null;
    const seen = new Set<string>();
    const items: SerpProductItem[] = [];
    const rawItems = Array.isArray(parsed?.items) ? parsed!.items! : [];
    // Bir xil manzil bir nechta taklifda uchrasa — bu mahsulot emas, katalog sahifasi
    const urlUse = new Map<string, number>();
    for (const r of rawItems) urlUse.set(String(r?.url || ''), (urlUse.get(String(r?.url || '')) || 0) + 1);
    for (const raw of rawItems) {
      const title = String(raw?.title || '').replace(/\s+/g, ' ').trim().slice(0, 110);
      const priceNum = Math.round(Number(String(raw?.price ?? '').replace(/[^\d.]/g, '')));
      const store = storeFor(String(raw?.url || ''));
      // Faqat ruxsat etilgan do'kon manzili, aniq narx va nomi bor takliflar qabul qilinadi
      if (!store || title.length < 4 || !Number.isFinite(priceNum) || priceNum < 10000 || priceNum > 2_000_000_000) continue;
      // Asosiy qidiruvdagi qoida: faqat so'ralgan texnikaning o'zi (kimyo, ehtiyot qism va boshqa tur emas)
      const cls = classifyTitle(title);
      if (!asked.accessory && cls.kind === 'accessory') continue;
      if (wanted && cls.type && !typeAccepts(wanted.key, cls.type.key)) continue;
      if (wanted?.household && isCarVersion(title) && !isCarVersion(query)) continue;
      if (wanted?.household && priceNum < wanted.minPrice) continue;
      const k = `${store.name}|${title.toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (badOfferLink({ url: store.href, title, aiFound: true })) continue; // turkum sahifasi yoki boshqa mahsulot
      items.push({
        id: generateUniqueId(),
        title,
        price: `${priceNum.toLocaleString('uz-UZ').replace(/,/g, ' ')} so‘m`,
        priceNumber: priceNum,
        source: store.name,
        storeBadge:
          raw?.listing || (urlUse.get(String(raw?.url || '')) || 0) > 1
            ? 'AI topdi · havola do‘kon katalogiga olib boradi'
            : 'AI topdi · narxni do‘konda tekshiring',
        link: store.href,
        directUrl: store.href,
        thumbnail: '',
        images: [],
        snippet: `${store.name} saytidan AI qidiruvi orqali topildi.`,
        region,
        keySpecs: [],
        badges: [],
        provider: 'claude-web',
        ...(wanted ? { category: cls.type?.key || wanted.key } : {}),
      } as SerpProductItem);
      if (items.length >= 14) break;
    }
    if (items.length > 0) {
      CACHE.set(key, { at: Date.now(), items });
      if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value as string);
    }
    return NextResponse.json({ success: true, items: affordable(items) });
  } catch (e) {
    console.error('[search-more]', e);
    return NextResponse.json({ success: false, items: [] }, { status: 500 });
  }
}
