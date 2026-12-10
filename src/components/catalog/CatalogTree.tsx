'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { CATALOG_TREE, normalizeText } from '@/lib/specialties';

const norm = (v: string) => normalizeText(v).trim();

/**
 * Tartibli katalog: guruh → toifa → brend. Har qanday tanlov qidiruvni ishga tushiradi.
 */
export default function CatalogTree({ onSearch }: { onSearch: (query: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  // Telefonda guruhlar yig‘ilgan holda turadi; noutbukda hammasi ochiq (md:block)
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const groups = useMemo(() => {
    const f = norm(filter);
    if (!f) return CATALOG_TREE;
    return CATALOG_TREE.map((g) => ({
      ...g,
      items: g.items.filter(
        (it) => norm(it.label).includes(f) || norm(it.query).includes(f) || it.brands.some((b) => norm(b).includes(f))
      ),
    })).filter((g) => g.items.length > 0);
  }, [filter]);

  return (
    <div className="mt-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <h2 className="text-lg font-extrabold text-[#0F172A] tracking-tight">Toifalar bo‘yicha tanlang</h2>
        <div className="flex items-center bg-white border border-[#E7E9F2] rounded-xl px-3 py-2 sm:w-72 focus-within:border-[#2563EB]">
          <Search className="w-4 h-4 text-[#94A3B8] mr-2 shrink-0" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Toifa yoki brendni yozing…"
            className="w-full bg-transparent outline-none text-sm text-[#0F172A] placeholder:text-[#94A3B8]"
          />
        </div>
      </div>

      {groups.length === 0 && (
        <p className="text-sm text-[#64748B] bg-white border border-[#E7E9F2] rounded-2xl p-4">
          Bunday toifa topilmadi. Yuqoridagi qidiruvga mahsulot nomini yozib ko‘ring.
        </p>
      )}

      <div className="space-y-2.5 md:space-y-6">
        {groups.map((g) => (
          <section key={g.id}>
            <button
              type="button"
              onClick={() => setOpenGroup(openGroup === g.id ? null : g.id)}
              aria-expanded={openGroup === g.id || Boolean(filter.trim())}
              className="w-full flex items-center gap-2.5 text-left bg-white md:bg-transparent border border-[#E7E9F2] md:border-0 rounded-2xl md:rounded-none px-3.5 py-3.5 md:p-0 md:mb-2.5 md:cursor-default"
            >
              <span className="text-xl md:text-base">{g.icon}</span>
              <span className="flex-1 md:flex-none text-[15px] md:text-sm font-extrabold text-[#0F172A]">{g.title}</span>
              <span className="text-[11px] font-semibold text-[#94A3B8]">{g.items.length} ta toifa</span>
              <ChevronDown className={`md:hidden w-5 h-5 text-[#64748B] transition-transform ${openGroup === g.id || filter.trim() ? 'rotate-180' : ''}`} />
            </button>
            <div className={`${openGroup === g.id || filter.trim() ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 mt-2 md:mt-0`}>
              {g.items.map((it) => {
                const id = `${g.id}:${it.key}`;
                const isOpen = open === id || Boolean(filter.trim());
                return (
                  <div key={id} className="bg-white rounded-2xl border border-[#E7E9F2] hover:border-[#2563EB]/40 transition-colors">
                    <div className="flex items-center">
                      <button
                        type="button"
                        onClick={() => onSearch(it.query)}
                        className="flex-1 flex items-center gap-2.5 p-3 text-left cursor-pointer min-w-0"
                      >
                        <span className="w-9 h-9 rounded-xl bg-[#EFF6FF] flex items-center justify-center text-lg shrink-0">{it.icon}</span>
                        <span className="font-bold text-sm text-[#0F172A] leading-snug truncate">{it.label}</span>
                      </button>
                      {it.brands.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setOpen(open === id ? null : id)}
                          aria-label={`${it.label}: brendlar`}
                          aria-expanded={isOpen}
                          className="p-3 text-[#64748B] hover:text-[#2563EB] cursor-pointer"
                        >
                          <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </button>
                      )}
                    </div>
                    {isOpen && it.brands.length > 0 && (
                      <div className="px-3 pb-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSearch(it.query)}
                          className="px-2.5 py-1 rounded-lg bg-[#2563EB] text-white text-xs font-bold cursor-pointer"
                        >
                          Barcha brendlar
                        </button>
                        {it.brands.map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => onSearch(`${b} ${it.query}`)}
                            className="px-2.5 py-1 rounded-lg bg-[#F1F5F9] hover:bg-[#DBEAFE] text-xs font-semibold text-[#334155] hover:text-[#1D4ED8] cursor-pointer transition-colors"
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
