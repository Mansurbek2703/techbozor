'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bot, ChevronRight, ExternalLink, Send, X } from 'lucide-react';
import type { SerpProductItem } from '@/lib/serpapi';
import { planReply, type AdviserPlan } from '@/lib/adviser';
import { getAppliance } from '@/lib/appliances';
import { attributesOf, facetsFor, matches, type Selected } from '@/lib/smart-filters';
import Overlay from '@/components/Overlay';
import ProductImage from '@/components/product/ProductImage';
import { byPrice } from '@/components/product/cheapest';
import { modelKey } from '@/components/product/model-key';
import { askedIn, loadType } from '@/components/product/useSmartFilters';

/** Yuqoridagi qidiruv qaytaradigan natija: maslahatchi ham aynan shundan foydalanadi */
export interface SearchEntry {
  products: SerpProductItem[];
  ai_advice: string;
  dynamic_chips: string[];
  corrected_query: string | null;
  appliance_key: string | null;
  clarify: { question: string; market: string | null; groups: Array<{ id: string; label: string; options: Array<{ label: string; query: string }> }> } | null;
  budget_note: { max: number; over: boolean } | null;
}

interface Message {
  id: number;
  mine?: boolean;
  text: string;
  items?: SerpProductItem[];
  all?: { query: string; facets?: Selected; count: number };
  /** Aniqlashtirish tugmalari: bosilsa shu so'rov yuboriladi */
  chips?: Array<{ label: string; query: string }>;
}

const som = (n?: number) => `${(n || 0).toLocaleString('ru-RU').replace(/,/g, ' ')} so‘m`;
const HELLO = 'Assalomu alaykum! Qanday texnika kerakligini o‘z so‘zingiz bilan yozing: do‘konlardagi takliflardan mosini va arzonini topib beraman.';
const EXAMPLES = ['20 kv xonaga konditsioner', '5 kishilik oilaga kir yuvish mashinasi', 'Muzlatgich 5 mln gacha', 'Televizor 55 dyuym'];
const AFTER = ['Eng arzoni qaysi?', 'Kafolati qanday?', 'Muddatli to‘lov bormi?', 'Yetkazib beriladimi?'];

type Topic = Extract<AdviserPlan, { kind: 'answer' }>['topic'];
function answer(topic: Topic, items: SerpProductItem[]): Pick<Message, 'text' | 'items'> {
  const some = (key: 'warranty' | 'installment' | 'deliveryInfo') => byPrice(items.filter((p) => p[key])).slice(0, 3);
  const listed = (found: SerpProductItem[], key: 'warranty' | 'installment' | 'deliveryInfo') => found.map((p) => `• ${p.title} (${p.source}): ${p[key]}`).join('\n');
  switch (topic) {
    case 'hello': return { text: HELLO };
    case 'thanks': return { text: 'Arzimaydi! Yana biror narsa kerak bo‘lsa, yozing.' };
    case 'who': return { text: 'Men Arzon oling maslahatchisiman. Do‘konlardan yig‘ilgan takliflar bazasidan mahsulot qidiraman, xonangiz yoki oilangizga mos o‘lchamni aytaman va eng arzonini ko‘rsataman.' };
    case 'warranty': {
      const found = some('warranty');
      return found.length
        ? { text: `Topilgan takliflarda kafolat shunday ko‘rsatilgan:\n${listed(found, 'warranty')}`, items: found }
        : { text: 'Kafolat muddati do‘kon va modelga bog‘liq. Taklifni ochib, «Parametrlar»da kafolatni ko‘ring. U yerda yozilmagan bo‘lsa, do‘kondan so‘rang va kafolat talonini oling.' };
    }
    case 'installment': {
      const found = some('installment');
      return found.length
        ? { text: `Muddatli to‘lovi yozilgan takliflar:\n${listed(found, 'installment')}`, items: found }
        : { text: 'Bu takliflarda muddatli to‘lov shartlari yozilmagan. Do‘kon nomini bosib, uning sahifasida tekshiring: ko‘p do‘konda 6–12 oyga bo‘lib to‘lash mumkin, lekin umumiy narx naqddan qimmatroq bo‘lishi mumkin.' };
    }
    case 'delivery': {
      const found = some('deliveryInfo');
      return found.length
        ? { text: `Yetkazib berish shunday ko‘rsatilgan:\n${listed(found, 'deliveryInfo')}`, items: found }
        : { text: 'Yetkazib berish narxi va muddati do‘kon hamda hududingizga bog‘liq. Taklifdagi do‘kon nomini bossangiz, sahifasida shartlari ko‘rinadi.' };
    }
    case 'cheaper': return { text: 'Maishiy texnikada «Yanada arzonroq olish» tugmasini bosing. So‘rovingiz sotuvchilarga boradi va 14 soat ochiq turadi, kelgan takliflarni «So‘rovlarim»da ko‘rasiz.' };
    case 'compare': return { text: 'Taklifdagi «Solishtirish» tugmasini bosib, bir nechta modelni tanlang. Keyin pastda chiqqan tugma ularni yonma-yon ko‘rsatadi.' };
    case 'seller': return { text: 'Do‘koningiz bo‘lsa, «Sotuvchi» bo‘limida ro‘yxatdan o‘ting. Xaridorlar so‘rovlari shu yerga keladi va narx taklif qila olasiz.' };
    default: return { text: 'Men mahsulot tanlashda yordam beraman. Qanday texnika kerakligini, budjetingizni yoki xona o‘lchamini yozing.' };
  }
}

/** Har model bir marta: bitta televizor uch do'kondan uchta karta bo'lib chiqmaydi */
function picks(items: SerpProductItem[], n: number): SerpProductItem[] {
  const seen = new Set<string>();
  return byPrice(items).filter((p) => {
    const k = modelKey(p.title) || p.title;
    return seen.has(k) ? false : Boolean(seen.add(k));
  }).slice(0, n);
}

/** Matndagi [nom](havola) va **qalin** yozuvlar */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*)/g).map((part, i) => {
        const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        if (link) return <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold underline text-[#4F46E5]">{link[1]}<ExternalLink className="w-3 h-3" /></a>;
        const bold = part.match(/^\*\*([^*]+)\*\*$/);
        return bold ? <strong key={i}>{bold[1]}</strong> : <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
}

/** Maslahatchi oynasi. Suhbat yopib-ochilganda saqlanadi, shuning uchun komponent doim turadi, oyna esa `open` bilan */
export default function Adviser({ open, onClose, query, type, shown, region, search, onOpen, onShowAll }: {
  open: boolean;
  onClose: () => void;
  /** Ekrandagi qidiruv, uning turi va takliflari */
  query: string;
  type: string | null;
  shown: SerpProductItem[];
  region: string;
  search: (q: string) => Promise<SearchEntry | null>;
  onOpen: (p: SerpProductItem) => void;
  onShowAll: (q: string, facets?: Selected) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([{ id: 0, text: HELLO }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  /** Suhbatdagi oxirgi qidiruv; ekranda yangi qidiruv bo'lsa — o'sha */
  const [last, setLast] = useState<{ query: string; type: string | null; items: SerpProductItem[]; facets?: Selected } | null>(null);
  useEffect(() => { setLast(null); }, [query]);
  const nextId = useRef(1);
  const scroll = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);

  // Javob uzun bo'lsa ham boshidan o'qiladi
  useEffect(() => {
    if (!open || !scroll.current) return;
    if (busy || !answerRef.current) scroll.current.scrollTop = scroll.current.scrollHeight;
    else answerRef.current.scrollIntoView({ block: 'start' });
  }, [messages, busy, open]);

  const now = last || { query, type, items: shown, facets: undefined };

  const find = async (plan: Extract<AdviserPlan, { kind: 'search' }>): Promise<Omit<Message, 'id'>> => {
    const found = await search(plan.query);
    if (!found) return { text: 'Qidiruvda uzilish bo‘ldi. Birozdan keyin qayta yozib ko‘ring.', chips: [{ label: 'Qayta qidirish', query: plan.query }] };
    const asked = found.corrected_query || plan.query;
    const key = found.appliance_key;
    let items = found.products;
    let facets = plan.facets;
    let text = plan.note ? `${plan.note}\n\n` : '';
    if (facets && key && getAppliance(key)?.household) {
      // Yuqoridagi filtrlar bilan bir xil: qidiruv natijasi va bazadagi shu turdagi hamma taklif
      const defs = facetsFor(key);
      const want = { ...askedIn(asked, defs), ...facets };
      const top = found.budget_note?.max || Infinity;
      const pool = (await loadType(key).catch(() => [])).filter((o) => (o.priceNumber || 0) <= top && matches(o.attrs, want) === 'yes');
      const own = items.filter((p) => matches(attributesOf(p, defs), facets as Selected) === 'yes');
      const seen = new Set(own.map((p) => p.link));
      const fit = [...own, ...(pool.filter((o) => !seen.has(o.link)) as unknown as SerpProductItem[])];
      if (fit.length) items = fit;
      else { facets = undefined; if (items.length) text += 'Aynan shu o‘lchamdagi taklif topilmadi, boshqa o‘lchamdagilarini ko‘rsataman. '; }
    }
    setLast({ query: asked, type: key, items, facets });
    if (!items.length) return { text: `${text}«${asked}» bo‘yicha taklif topilmadi. Nomini boshqacha yozing yoki brend va modelini ayting.` };
    const best = picks(items, 3);
    if (found.corrected_query) text += `«${found.corrected_query}» deb qidirdim. `;
    if (found.budget_note?.over) text += `${som(found.budget_note.max)}gacha taklif yo‘q, eng yaqin narxlarni ko‘rsataman. `;
    text += best.length ? `${items.length} ta taklif bor, eng arzoni ${som(best[0].priceNumber)} (${best[0].source}).` : `${items.length} ta taklif bor.`;
    const group = facets ? undefined : found.clarify?.groups[0];
    if (group) text += `\n${found.clarify?.question}`;
    return { text, items: best, all: { query: asked, facets, count: items.length }, chips: group?.options.slice(0, 6) };
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    setInput('');
    setMessages((m) => [...m, { id: nextId.current++, mine: true, text }]);
    const reply = (m: Omit<Message, 'id'>) => setMessages((all) => [...all, { id: nextId.current++, ...m }]);
    const plan = planReply(text, { query: now.query, type: now.type, hasItems: now.items.length > 0, facets: now.facets });
    if (plan.kind === 'answer') { reply(answer(plan.topic, now.items)); return; }
    if (plan.kind === 'cheapest') {
      const [best] = picks(now.items, 1);
      reply(best ? { text: `«${now.query}» bo‘yicha eng arzoni ${best.source} do‘konida: ${som(best.priceNumber)}.`, items: [best] } : answer('help', []));
      return;
    }
    setBusy(true);
    try {
      if (plan.kind === 'search') { reply(await find(plan)); return; }
      // Mahsulotga oid bo'lmagan savol: AI ulangan bo'lsa u javob beradi, aks holda nimada yordam bera olishimiz aytiladi
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text, region, activeQuery: now.query,
          history: messages.slice(-8).map((m) => ({ role: m.mine ? 'user' : 'model', content: m.text })),
          found: now.items.slice(0, 20).map((p) => ({ title: p.title, price: p.priceNumber, store: p.source, url: p.directUrl || p.link })),
        }),
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      reply(res?.reply && !res.degraded ? { text: res.reply } : answer('help', []));
    } catch {
      reply({ text: 'Javob olishda uzilish bo‘ldi. Birozdan keyin qayta yozib ko‘ring.' });
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  const quick = now.items.length ? AFTER : EXAMPLES;
  return (
    <Overlay side onClose={onClose}>
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
        <div className="pl-4 pr-2 py-3 border-b border-[#E7E9F2] flex items-center gap-3 shrink-0">
          <span className="w-10 h-10 rounded-xl bg-[#4F46E5] text-white flex items-center justify-center shrink-0"><Bot className="w-6 h-6" /></span>
          <div className="flex-1 min-w-0">
            <h3 className="font-extrabold text-base text-[#0F172A] leading-snug">Maslahatchi</h3>
            <p className="text-sm text-[#64748B] truncate">Do‘konlar bazasidan topib beradi</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Yopish" className="w-11 h-11 shrink-0 rounded-xl cursor-pointer flex items-center justify-center text-[#475569] hover:bg-[#EEF0FF]"><X className="w-5 h-5" /></button>
        </div>

        <div ref={scroll} className="flex-1 min-h-0 p-4 overflow-y-auto overscroll-contain space-y-4" aria-live="polite">
          {messages.map((m, i) => (
            <div key={m.id} ref={i === messages.length - 1 && !m.mine && i > 0 ? answerRef : undefined} className={m.mine ? 'flex justify-end' : 'space-y-2'}>
              <div className={`w-fit max-w-[92%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-line break-words ${m.mine ? 'bg-[#4F46E5] text-white rounded-br-md' : 'bg-[#F1F3FB] text-[#0F172A] rounded-bl-md'}`}>
                <Rich text={m.text} />
              </div>
              {m.items?.map((p) => (
                <button key={p.id} type="button" onClick={() => onOpen(p)} className="w-full flex items-center gap-3 p-2.5 rounded-xl border border-[#E7E9F2] hover:border-[#6366F1] bg-white text-left cursor-pointer">
                  <span className="w-14 h-14 shrink-0 rounded-lg border border-[#EEF0F6] overflow-hidden flex items-center justify-center bg-white"><ProductImage src={p.thumbnail} alts={p.images} alt="" className="w-full h-full object-contain" /></span>
                  <span className="flex-1 min-w-0">
                    <span className="text-sm font-semibold text-[#0F172A] leading-snug line-clamp-2">{p.title}</span>
                    <span className="block text-sm mt-0.5"><b className="text-[#0F172A]">{som(p.priceNumber)}</b> <span className="text-[#64748B]">{p.source}</span></span>
                  </span>
                  <ChevronRight className="w-5 h-5 shrink-0 text-[#94A3B8]" />
                </button>
              ))}
              {m.all && (
                <button type="button" onClick={() => onShowAll(m.all!.query, m.all!.facets)} className="w-full min-h-[44px] rounded-xl bg-[#EEF0FF] hover:bg-[#E0E3FB] text-[#4338CA] text-sm font-bold cursor-pointer">
                  {m.all.count > 1 ? `Hammasini ko‘rish (${m.all.count} ta)` : 'Qidiruvda ochish'}
                </button>
              )}
              {m.chips && (
                <div className="flex flex-wrap gap-1.5">
                  {m.chips.map((c) => (
                    <button key={c.label + c.query} type="button" disabled={busy} onClick={() => send(c.query)} className="min-h-[40px] px-3 rounded-xl border border-[#C7CEFA] bg-white hover:bg-[#EEF0FF] text-sm font-semibold text-[#4338CA] cursor-pointer disabled:opacity-50">{c.label}</button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {busy && (
            <div className="flex gap-2 items-center text-sm text-[#64748B] font-semibold">
              <span className="w-4 h-4 border-2 border-[#6366F1] border-t-transparent rounded-full animate-spin" />
              Do‘konlar bazasidan qidirilmoqda…
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-[#E7E9F2] p-3 space-y-2.5">
          <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] -mx-3 px-3">
            {quick.map((t) => (
              <button key={t} type="button" disabled={busy} onClick={() => send(t)} className="shrink-0 min-h-[40px] px-3 rounded-xl bg-white border border-[#DDE2FB] hover:border-[#6366F1] text-sm font-semibold text-[#334155] cursor-pointer disabled:opacity-50">{t}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="flex items-center gap-2">
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Nima kerakligini yozing" aria-label="Maslahatchiga savol" enterKeyHint="send" autoComplete="off" className="flex-1 min-w-0 min-h-[48px] bg-[#F1F3FB] border border-[#E7E9F2] rounded-xl px-3.5 text-base text-[#0F172A] outline-none focus:border-[#6366F1]" />
            <button type="submit" disabled={busy || !input.trim()} aria-label="Yuborish" className="w-12 h-12 shrink-0 rounded-xl bg-[#4F46E5] text-white flex items-center justify-center hover:bg-[#4338CA] cursor-pointer disabled:opacity-40 disabled:cursor-default"><Send className="w-5 h-5" /></button>
          </form>
        </div>
      </div>
    </Overlay>
  );
}
