'use client';

import React, { useEffect, useRef } from 'react';

/** Ochiq oynalar navbati: Esc faqat eng ustidagisini yopadi */
const open: symbol[] = [];

/**
 * Hamma oynalar uchun bitta fon. Balandligi globals.css dagi .app-overlay orqali cheklanadi (vh ishlatilmaydi:
 * desktopda sahifa kattalashtirilgani uchun vh oynani ekrandan chiqarib yuboradi).
 * form — to'ldiriladigan oyna: chetini bosish yoki Esc yozilganini yo'qotmasin, faqat X yopadi.
 * side — o'ng tomondan ochiladigan panel (AI maslahatchi, sevimlilar).
 */
export default function Overlay({ onClose, side = false, form = false, children }: { onClose: () => void; side?: boolean; form?: boolean; children: React.ReactNode }) {
  const close = useRef(onClose);
  close.current = form ? () => {} : onClose;
  // Matnni belgilab, sichqonchani oynadan tashqarida qo'yib yuborish oynani yopmasin
  const pressed = useRef(false);

  useEffect(() => {
    const id = Symbol();
    open.push(id);
    document.documentElement.classList.add('overlay-open');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && open[open.length - 1] === id) close.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(id), 1);
      if (!open.length) document.documentElement.classList.remove('overlay-open');
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className={side ? 'app-overlay app-overlay-side' : 'app-overlay'}
      onPointerDown={(e) => { pressed.current = e.target === e.currentTarget; }}
      onClick={(e) => { e.stopPropagation(); if (pressed.current && e.target === e.currentTarget) close.current(); }}
    >
      {children}
    </div>
  );
}
