/**
 * Maslahatchi suhbatini tushunish: savolga tayyor javob beriladimi yoki qidiriladimi.
 * O'zi hech narsa qidirmaydi va to'qimaydi: takliflarni yuqoridagi qidiruvning o'zi topadi, pullik AI kerak emas.
 */
import { parseQueryType } from './appliances';
import { latin } from './text-normalize';
import { attributesOf, facetsFor, type Selected } from './smart-filters';
import { filterBrand, OTHER_BRAND } from '@/components/product/brand';

export interface AdviserContext {
  /** Oxirgi qidiruv va uning texnika turi: "Samsungi bormi?" kabi davomli savollar uchun */
  query: string;
  type: string | null;
  hasItems: boolean;
  /** Oldingi javobda maydon yoki oila sonidan kelib chiqqan o'lcham: davomli savolda ham saqlanadi */
  facets?: Selected;
}

export type AdviserPlan =
  | { kind: 'answer'; topic: 'hello' | 'thanks' | 'who' | 'warranty' | 'installment' | 'delivery' | 'cheaper' | 'compare' | 'seller' | 'help' }
  /** Oxirgi topilganlar ichidan eng arzoni */
  | { kind: 'cheapest' }
  /** Mahsulotga oid bo'lmagan savol */
  | { kind: 'other' }
  | { kind: 'search'; query: string; facets?: Selected; note?: string };

const QUESTION = /\?|\b(qanday|qanaqa|qancha|qachon|qayerda|qayerdan|nima|nega|nimaga|necha|bormi|boladimi|mumkinmi|beriladimi|kak|kakoy|kakaya|skolko|est li|pochemu)\b/;
const TOPICS: Array<[Extract<AdviserPlan, { kind: 'answer' }>['topic'], RegExp]> = [
  ['warranty', /\b(kafolat\w*|garanti\w*)/],
  ['installment', /\b(muddatli|nasiya\w*|bolib tolash|kredit\w*|rassrochk\w*)/],
  ['delivery', /\b(yetkaz\w*|dostavk\w*)/],
  ['cheaper', /\b(yanada arzon\w*|chegirma\w*|narx\w* tushir\w*|soro?v (yubor|qoldir)\w*|skidk\w*)/],
  ['compare', /\b(solishtir\w*|taqqosla\w*|sravni\w*)/],
  ['seller', /\b(sotuvchi\w*|dokonim\w*|prodav\w*)/],
];
const FILLER = /^(menga|bizga|uyga|uchun|kerak|kerek|edi|tavsiya|maslahat|qiling|bering|ber|top|toping|topib|korsat|korsating|qidir|qidiring|iltimos|sotib|olmoqchiman|olmoqchimiz|olaman|olsam|yaxshi|yaxshisi|zor|qaysi|qanday|qanaqa|bormi|boladi|xonaga|xonali|oilamiz|oilaga|oila|bizda|mos|si|na|dlya|nujen|nujna|kupit)$/;

const BUDGET = /\d[\d.,\s]*(?:(?:mln|million)\S*(?:\s+so[‘'’ʻ`]?m\S*)?(?:\s+gacha)?|so[‘'’ʻ`]?m\S*\s+gacha|gacha)/i;

const area = (t: string) => Number(t.match(/(\d{1,3})\s?(?:kv\b|kvadrat\w*|m2\b|m²|kub)/)?.[1] || 0);
const people = (t: string) => Number(t.match(/(\d{1,2})\s?(?:kishi\w*|nafar\w*|odam\w*|jon\b|chelovek)/)?.[1] || 0);

/** Xona maydoni yoki oila soniga mos o'lcham (keng tarqalgan savdo me'yori; filtr nomlari smart-filters dagidek) */
export function sizeAdvice(type: string | null, text: string): { facets: Selected; note: string } | null {
  const t = latin(text);
  const m = area(t);
  const n = people(t);
  if (type === 'ac' && m >= 5) {
    const btu = m <= 25 ? '7–9 (25 m² gacha)' : m <= 35 ? '12 (35 m² gacha)' : m <= 50 ? '18 (50 m² gacha)' : m <= 70 ? '24 (70 m² gacha)' : '30 va kuchli';
    return { facets: { btu: [btu] }, note: `${m} m² xonaga odatda ${btu.split(' ')[0]}${m <= 70 ? ' ming BTU' : ' ming BTU va undan kuchli'} konditsioner mos keladi. Xona quyoshli yoki shifti baland bo‘lsa, bir pog‘ona kuchlirog‘ini oling.` };
  }
  if (type === 'washing' && n > 0) {
    const load = n <= 2 ? ['5 kg gacha', '6 kg'] : n <= 4 ? ['7 kg', '8 kg'] : ['8 kg', '9 kg', '10 kg va katta'];
    return { facets: { load }, note: `${n} kishilik oilaga odatda ${n <= 2 ? '5–6 kg' : n <= 4 ? '7–8 kg' : '8 kg va undan katta'} sig‘imli kir yuvish mashinasi yetadi.` };
  }
  if (type === 'fridge' && n > 0) {
    const volume = n <= 2 ? ['200–299 litr'] : n <= 4 ? ['300–399 litr'] : ['400–499 litr', '500 litr va katta'];
    return { facets: { volume }, note: `${n} kishilik oilaga odatda ${n <= 2 ? '200–300' : n <= 4 ? '300–400' : '400'} litr${n > 4 ? 'dan katta' : ''} muzlatgich mos keladi.` };
  }
  if (type === 'water_heater' && n > 0) {
    const volume = n <= 2 ? ['40–50 litr'] : n <= 4 ? ['60–80 litr'] : ['100 litr va katta'];
    return { facets: { volume }, note: `${n} kishilik oilaga odatda ${n <= 2 ? '50' : n <= 4 ? '80' : '100'} litrli suv isitgich yetadi.` };
  }
  return null;
}

const SUFFIX = /(niki|ning|dan|ni|si|i)$/i;
/** "Artelniki", "Samsungi" → Artel, Samsung */
const brandOf = (text: string): string | null => [text, text.replace(SUFFIX, '')].map(filterBrand).find((b) => b !== OTHER_BRAND) || null;

/** "qaysi televizor yaxshi?" → "televizor": suhbat so'zlari qidiruvga bormaydi */
function shortQuery(text: string): string {
  return text
    .replace(/[?!]+|,(?!\d)/g, ' ')
    .replace(/\b(muddatli|bo[‘'’ʻ`]?lib) to[‘'’ʻ`]?l\S*/gi, ' ')
    .split(/\s+/)
    .filter((w) => w && !FILLER.test(latin(w)))
    .map((w) => {
      const brand = brandOf(w);
      return brand && w.toLowerCase().startsWith(brand.toLowerCase()) ? brand : w;
    })
    .join(' ');
}

export function planReply(message: string, ctx: AdviserContext): AdviserPlan {
  const text = message.trim();
  const t = latin(text);
  if (/^(assalom\w*|salom\w*|hello|hi|privet|zdravstvuy\w*)\b/.test(t) && t.split(' ').length <= 3 && !parseQueryType(text).type) return { kind: 'answer', topic: 'hello' };
  if (/^(katta |kottakon )?(rahmat|raxmat|spasibo|tashakkur)\b/.test(t)) return { kind: 'answer', topic: 'thanks' };
  if (/\b(kimsan|kimsiz|isming\w*|robotmisan|nima qila olasan\w*|nima qila olasiz)\b/.test(t)) return { kind: 'answer', topic: 'who' };

  const type = parseQueryType(text).type;
  const asks = QUESTION.test(t);
  const topic = TOPICS.find(([, re]) => re.test(t))?.[0];
  if (topic && (!type || asks)) return { kind: 'answer', topic };
  if (!type && ctx.hasItems && /\b(eng arzon\w*|arzoni qaysi|qaysi biri arzon\w*|samiy desh\w*)/.test(t)) return { kind: 'cheapest' };

  if (type) {
    const size = sizeAdvice(type.key, text);
    // Maydon yoki oila soni o'lcham filtriga aylandi: so'rovda brend va tur qoladi
    if (size) return { kind: 'search', query: [brandOf(text), type.uz, text.match(BUDGET)?.[0].trim()].filter(Boolean).join(' '), ...size };
    return { kind: 'search', query: shortQuery(text) || text };
  }

  // Davomli savol: "Samsungi bormi?", "5 mln gacha", "55 dyuymlisi" — oldingi qidiruvga qo'shiladi
  if (ctx.query && ctx.type) {
    const size = sizeAdvice(ctx.type, text);
    if (size) return { kind: 'search', query: ctx.query, facets: size.facets, note: size.note };
    const brand = shortQuery(text).split(' ').some((w) => brandOf(w));
    const budget = /\d.*\b(mln|million\w*|gacha|som\w*)\b/.test(t);
    const said = Object.entries(attributesOf({ title: text, source: '' }, facetsFor(ctx.type))).filter(([, v]) => v.length > 0).map(([id]) => id);
    const feature = said.length > 0;
    if (brand || budget || feature) {
      const old = filterBrand(ctx.query);
      const base = (brand && old !== OTHER_BRAND ? ctx.query.replace(new RegExp(old.replace(/[^\w]/g, '.'), 'i'), ' ') : ctx.query)
        // Yangi narx aytilsa, eski narx sharti olib tashlanadi
        .replace(budget ? BUDGET : /$^/, ' ');
      // Xaridor o'lchamni o'zi aytsa, oldin tavsiya qilingani bekor bo'ladi
      const kept = Object.entries(ctx.facets || {}).filter(([id]) => !said.includes(id));
      return { kind: 'search', query: `${base} ${shortQuery(text)}`.replace(/\s+/g, ' ').trim(), ...(kept.length ? { facets: Object.fromEntries(kept) } : {}) };
    }
  }
  if (asks && !/\d{2,}/.test(t)) return { kind: 'other' };
  return { kind: 'search', query: text };
}
