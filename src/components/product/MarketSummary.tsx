'use client';

import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown } from 'lucide-react';
import type { SerpProductItem } from '@/lib/serpapi';
import { detectBrand } from './brand';

type Mode = 'brand' | 'store';
interface Row { name: string; count: number; min: number; avg: number; max: number; cheapestStore: string; models: number }

const fmt = (n: number) => `${Math.round(n).toLocaleString('ru-RU')} so‘m`;

function summarize(products: SerpProductItem[], mode: Mode): Row[] {
  const groups = new Map<string, SerpProductItem[]>();
  for (const p of products) {
    if (!p.priceNumber || p.priceNumber <= 0) continue;
    const k = mode === 'brand' ? detectBrand(p.title) : p.source;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(p);
  }
  return Array.from(groups.entries())
    .map(([name, list]) => {
      const prices = list.map((p) => p.priceNumber as number);
      const min = Math.min(...prices);
      const cheapest = list.find((p) => p.priceNumber === min)!;
      return {
        name,
        count: list.length,
        min,
        max: Math.max(...prices),
        avg: prices.reduce((a, b) => a + b, 0) / prices.length,
        cheapestStore: mode === 'brand' ? cheapest.source : detectBrand(cheapest.title),
        models: new Set(list.map((p) => p.title.toLowerCase())).size,
      };
    })
    .sort((a, b) => a.min - b.min);
}

/**
 * Topilgan takliflarni brendlar va do‘konlar kesimida taqqoslash.
 * Qatorni bosish — shu brend yoki do‘kon bo‘yicha filtrlaydi.
 */
export default function MarketSummary({
  products,
  selectedBrand,
  selectedStore,
  onBrand,
  onStore,
}: {
  products: SerpProductItem[];
  selectedBrand: string;
  selectedStore: string;
  onBrand: (b: string) => void;
  onStore: (s: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('brand');
  const rows = useMemo(() => summarize(products, mode), [products, mode]);
  const brandCount = useMemo(() => new Set(products.map((p) => detectBrand(p.title))).size, [products]);
  const storeCount = useMemo(() => new Set(products.map((p) => p.source)).size, [products]);
  if (products.length < 2) return null;
  const overallMin = rows.length ? rows[0].min : 0;
  const selected = mode === 'brand' ? selectedBrand : selectedStore;

  return (
    <div className="bg-white border border-[#E7E9F2] rounded-2xl mb-3 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full flex items-center gap-2.5 px-4 py-3 text-left cursor-pointer"
      >
        <span className="w-8 h-8 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
          <BarChart3 className="w-4 h-4" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-extrabold text-[#0F172A]">Brendlar va do‘konlar bo‘yicha taqqoslash</span>
          <span className="block text-[11px] text-[#64748B] font-medium">
            {brandCount} ta brend · {storeCount} ta do‘kon · {products.length} ta taklif
          </span>
        </span>
        <ChevronDown className={`w-5 h-5 text-[#64748B] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="px-4 pb-4">
          <div className="inline-flex p-1 rounded-xl bg-[#F1F5F9] mb-3">
            {(['brand', 'store'] as Mode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${mode === m ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'}`}
              >
                {m === 'brand' ? 'Brendlar' : 'Do‘konlar'}
              </button>
            ))}
          </div>
          <div className="overflow-x-auto -mx-4 px-4">
            <table className="min-w-full text-xs">
              <thead>
                <tr className="text-left text-[#64748B]">
                  <th className="py-2 pr-3 font-bold">{mode === 'brand' ? 'Brend' : 'Do‘kon'}</th>
                  <th className="py-2 pr-3 font-bold text-right">Takliflar</th>
                  <th className="py-2 pr-3 font-bold text-right">Eng arzon</th>
                  <th className="py-2 pr-3 font-bold text-right">O‘rtacha</th>
                  <th className="py-2 pr-3 font-bold text-right">Eng qimmat</th>
                  <th className="py-2 font-bold">{mode === 'brand' ? 'Eng arzoni qayerda' : 'Eng arzon brendi'}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const on = selected.toLowerCase() === r.name.toLowerCase();
                  return (
                    <tr
                      key={r.name}
                      onClick={() => (mode === 'brand' ? onBrand(on ? 'all' : r.name) : onStore(on ? 'all' : r.name))}
                      className={`border-t border-[#F1F5F9] cursor-pointer ${on ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'}`}
                      title="Bosing: shu bo‘yicha filtrlash"
                    >
                      <td className="py-2 pr-3 font-bold text-[#0F172A] whitespace-nowrap">
                        {r.name} {on && <span className="text-[#2563EB]">✓</span>}
                      </td>
                      <td className="py-2 pr-3 text-right text-[#475569]">{r.count}</td>
                      <td className={`py-2 pr-3 text-right font-extrabold whitespace-nowrap ${r.min === overallMin ? 'text-emerald-700' : 'text-[#0F172A]'}`}>
                        {fmt(r.min)}
                      </td>
                      <td className="py-2 pr-3 text-right text-[#475569] whitespace-nowrap">{fmt(r.avg)}</td>
                      <td className="py-2 pr-3 text-right text-[#475569] whitespace-nowrap">{fmt(r.max)}</td>
                      <td className="py-2 text-[#475569] whitespace-nowrap">{r.cheapestStore}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-[#94A3B8] mt-2">Qatorni bosing: natijalar shu {mode === 'brand' ? 'brend' : 'do‘kon'} bo‘yicha filtrlanadi.</p>
        </div>
      )}
    </div>
  );
}
