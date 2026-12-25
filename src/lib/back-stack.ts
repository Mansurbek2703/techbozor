'use client';

import { useEffect, useRef } from 'react';

/**
 * Qadam-baqadam orqaga qaytish.
 *
 * Har bir qadam (sahifa, qidiruv, bo'lim, ochilgan oyna) brauzer tarixida bitta yozuv. Shuning uchun Telegram'ning
 * «Orqaga» tugmasi, telefonning orqaga tugmasi/ishorasi va ilovadagi «Orqaga» tugmasi bir xil ishlaydi:
 * har bosishda aynan bitta qadam, necha qadam bo'lsa shuncha marta.
 *
 * history.state ga ikkita maydon qo'shiladi (Next.js o'z maydonlarini saqlab qoladi):
 *   arzonIdx     — ilova ichidagi tartib raqami (0 — birinchi ochilgan sahifa);
 *   arzonOverlay — shu yozuvni ochgan oyna identifikatori.
 */
type Overlay = { id: string; close: () => void };

const overlays: Overlay[] = [];
const stepListeners = new Set<() => void>();
const changeListeners = new Set<() => void>();
let lastIdx = -1;
let replaceNext = false;
let installed = false;
let seq = 0;

const state = (): any => window.history.state || {};
const notify = () => changeListeners.forEach((f) => f());

/** Joriy yozuvga tartib raqami beradi (Next.js havolalari orqali qo'shilgan yozuvlarda u bo'lmaydi) */
export function syncHistoryIndex() {
  if (typeof window === 'undefined') return;
  const cur = state().arzonIdx;
  if (typeof cur === 'number') lastIdx = cur;
  else {
    // Almashtirilgan sahifa (router.replace) yangi qadam emas
    if (!replaceNext || lastIdx < 0) lastIdx += 1;
    window.history.replaceState({ ...state(), arzonIdx: lastIdx }, '');
  }
  replaceNext = false;
  notify();
}

/** router.replace dan oldin chaqiriladi: joriy qadam o'rniga boshqa sahifa keladi */
export function markReplace() {
  replaceNext = true;
}

function onPopState() {
  const top = state().arzonOverlay as string | undefined;
  const at = top ? overlays.findIndex((o) => o.id === top) : -1;
  if (top && at === -1) {
    // Allaqachon yopilgan oynaning yozuvi: foydalanuvchi "bo'sh" bosishni sezmasligi uchun yana bir qadam orqaga
    window.history.back();
    return;
  }
  for (const o of overlays.splice(at + 1).reverse()) o.close();
  const idx = state().arzonIdx;
  if (typeof idx === 'number') lastIdx = idx;
  stepListeners.forEach((f) => f());
  const y = state().arzonScroll;
  if (typeof y === 'number') {
    // Bir marta tiklanadi: keyin shu sahifada oyna yopilganda sahifa sakramasin
    const { arzonScroll: _y, ...rest } = state();
    window.history.replaceState(rest, '');
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
  }
  notify();
}

export function installBackStack() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  // Sahifa oyna ochiq turganda yangilangan bo'lsa, eski belgi olib tashlanadi
  if (state().arzonOverlay) {
    const { arzonOverlay: _o, ...rest } = state();
    window.history.replaceState(rest, '');
  }
  window.addEventListener('popstate', onPopState);
}

/** Yangi qadam (qidiruv, bo'lim): manzil o'zgaradi, sahifa qayta yuklanmaydi */
export function pushStep(url: string) {
  installBackStack();
  const { arzonOverlay, arzonScroll: _s, ...rest } = state();
  if (arzonOverlay) {
    // Oyna ichidan yangi qadamga o'tildi: oyna yozuvi o'rniga yangi qadam yoziladi
    window.history.replaceState(rest, '', url);
  } else {
    window.history.replaceState({ ...state(), arzonScroll: window.scrollY }, '');
    lastIdx = (typeof rest.arzonIdx === 'number' ? rest.arzonIdx : lastIdx) + 1;
    window.history.pushState({ ...rest, arzonIdx: lastIdx }, '', url);
  }
  notify();
}

/** Orqaga/oldinga yurilganda chaqiriladi: sahifa holatini manzildan tiklaydi */
export function useStepChange(onChange: () => void) {
  const ref = useRef(onChange);
  ref.current = onChange;
  useEffect(() => {
    installBackStack();
    const f = () => ref.current();
    stepListeners.add(f);
    return () => { stepListeners.delete(f); };
  }, []);
}

/** Oyna (modal) uchun: ochiq turganda «Orqaga» sahifani emas, shu oynani yopadi */
export function useBackClose(isOpen: boolean, close: () => void) {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    if (!isOpen) return;
    installBackStack();
    const id = `o${Date.now().toString(36)}${++seq}`;
    const { arzonOverlay: prev, arzonScroll: _s, ...rest } = state();
    if (prev && !overlays.some((o) => o.id === prev)) {
      // Bir oyna yopilib, o'rniga boshqasi ochildi
      window.history.replaceState({ ...rest, arzonOverlay: id }, '');
    } else {
      lastIdx = (typeof rest.arzonIdx === 'number' ? rest.arzonIdx : lastIdx) + 1;
      window.history.pushState({ ...rest, arzonIdx: lastIdx, arzonOverlay: id }, '');
    }
    overlays.push({ id, close: () => ref.current() });
    notify();
    return () => {
      const i = overlays.findIndex((o) => o.id === id);
      if (i === -1) return; // «Orqaga» orqali yopilgan
      overlays.splice(i, 1);
      // Tugma bilan yopildi: yozuv ham olib tashlanadi (o'rniga boshqa oyna yoki qadam kelgan bo'lsa tegilmaydi)
      setTimeout(() => {
        if (state().arzonOverlay === id) window.history.back();
      }, 0);
    };
  }, [isOpen]);
}

/** Bitta qadam orqaga. Ilova shu sahifadan ochilgan bo'lsa (masalan bot tugmasidan) — yuqori sahifaga o'tadi */
export function goBack(toParent: () => void) {
  if (!(state().arzonIdx > 0) && !state().arzonOverlay) return toParent();
  let moved = false;
  const mark = () => { moved = true; };
  window.addEventListener('popstate', mark, { once: true });
  window.history.back();
  setTimeout(() => {
    window.removeEventListener('popstate', mark);
    if (!moved) toParent();
  }, 400);
}

export function hasStepsBack(): boolean {
  return typeof window !== 'undefined' && (state().arzonIdx > 0 || Boolean(state().arzonOverlay));
}

export function onBackStackChange(f: () => void): () => void {
  changeListeners.add(f);
  return () => { changeListeners.delete(f); };
}
