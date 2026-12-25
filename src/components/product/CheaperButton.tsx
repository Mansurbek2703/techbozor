'use client';

import { Zap } from 'lucide-react';
import type { SerpProductItem } from '@/lib/serpapi';
import { canAskCheaper } from '@/lib/appliances';

/** «Yanada arzonroq olish» — faqat platforma shug'ullanadigan texnikada; boshqa tovarda hech narsa chizilmaydi */
export default function CheaperButton({ item, onClick, className = '' }: { item: SerpProductItem; onClick: (p: SerpProductItem) => void; className?: string }) {
  if (!canAskCheaper(item)) return null;
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(item); }}
      title="Sotuvchilardan bundan ham arzon narx so‘rash"
      className={`rounded-xl bg-gradient-to-r from-[#6366F1] to-[#4F46E5] hover:from-[#4F46E5] hover:to-[#4338CA] text-white font-black flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition ${className}`}
    >
      <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300 shrink-0" />
      <span>Yanada arzonroq olish</span>
    </button>
  );
}
