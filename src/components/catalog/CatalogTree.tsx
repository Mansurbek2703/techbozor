'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { CATALOG_TREE } from '@/lib/specialties';

/**
 * Tartibli katalog: guruh → toifa → brend. Har qanday tanlov qidiruvni ishga tushiradi.
 */
export default function CatalogTree({ onSearch }: { onSearch: (query: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  // Guruhlar yig‘ilgan holda turadi, bosilganda toifalari ochiladi. Qidirilganda mos kelganlarning hammasi ochiq
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  return (
    <div className="mt-6">
      <h2 className="text-lg font-extrabold text-[#0F172A] tracking-tight mb-4">Toifalar bo‘yicha tanlang</h2>

      <div className="space-y-2.5">
        {CATALOG_TREE.map((g) => {
          const shown = openGroup === g.id;
          return (
          <section key={g.id} className={`rounded-2xl border bg-white overflow-hidden transition-colors ${shown ? 'border-[#C7CEFA]' : 'border-[#E7E9F2] hover:border-[#C7CEFA]'}`}>
            <button
              type="button"
              onClick={() => setOpenGroup(openGroup === g.id ? null : g.id)}
              aria-expanded={shown}
              aria-controls={`cat-${g.id}`}
              className="w-full min-h-[64px] flex items-center gap-3 text-left px-3.5 sm:px-5 py-3 cursor-pointer hover:bg-[#FAFBFF] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#4F46E5]"
            >
              <span className="w-11 h-11 rounded-xl bg-[#EFF6FF] flex items-center justify-center text-2xl shrink-0">{g.icon}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-base font-extrabold text-[#0F172A] leading-snug">{g.title}</span>
                <span className="block text-sm text-[#64748B] truncate">{g.items.map((it) => it.label).join(', ')}</span>
              </span>
              <span className="hidden sm:block text-sm font-semibold text-[#64748B] shrink-0">{g.items.length} ta toifa</span>
              <ChevronDown className={`w-5 h-5 text-[#64748B] shrink-0 transition-transform ${shown ? 'rotate-180' : ''}`} />
            </button>
            {shown && (
            <div id={`cat-${g.id}`} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 items-start px-3 sm:px-5 pb-4 pt-1">
              {g.items.map((it) => {
                const id = `${g.id}:${it.key}`;
                const isOpen = open === id;
                return (
                  <div key={id} className="bg-white rounded-2xl border border-[#E7E9F2] hover:border-[#2563EB]/40 transition-colors">
                    <div className="flex items-center">
                      <button
                        type="button"
                        onClick={() => onSearch(it.query)}
                        className="flex-1 flex items-center gap-2.5 p-3 text-left cursor-pointer min-w-0"
                      >
                        <span className="w-9 h-9 rounded-xl bg-[#EFF6FF] flex items-center justify-center text-lg shrink-0">{it.icon}</span>
                        <span className="font-bold text-[15px] text-[#0F172A] leading-snug">{it.label}</span>
                      </button>
                      {it.brands.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setOpen(open === id ? null : id)}
                          aria-label={`${it.label}: brendlar`}
                          aria-expanded={isOpen}
                          className="w-12 h-12 flex items-center justify-center text-[#64748B] hover:text-[#2563EB] cursor-pointer"
                        >
                          <ChevronDown className={`w-5 h-5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </button>
                      )}
                    </div>
                    {isOpen && it.brands.length > 0 && (
                      <div className="px-3 pb-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSearch(it.query)}
                          className="px-3 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-bold cursor-pointer"
                        >
                          Barcha brendlar
                        </button>
                        {it.brands.map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => onSearch(`${b} ${it.query}`)}
                            className="px-3 py-2 rounded-lg bg-[#F1F5F9] hover:bg-[#DBEAFE] text-xs font-semibold text-[#334155] hover:text-[#1D4ED8] cursor-pointer transition-colors"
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
            )}
          </section>
          );
        })}
      </div>
    </div>
  );
}
