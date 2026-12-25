/**
 * Uzoq hisob-kitoblar uchun: server jarayoni bitta, u band bo'lsa boshqa hamma so'rov kutadi.
 */

/** Shuncha vaqtdan keyin boshqa so'rovlarga navbat beriladi */
const SLICE_MS = 20;
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Sikl ichida chaqiriladi: vaqti kelgan bo'lsa, boshqa so'rovlarga navbat beradi */
export function pauser(): () => Promise<void> | null {
  let since = Date.now();
  return () => (Date.now() - since < SLICE_MS ? null : turn().then(() => { since = Date.now(); }));
}

/** Bo'laklarga bo'lingan hisob (har `yield` — to'xtash mumkin bo'lgan joy) birdaniga */
export function runNow<T>(steps: Generator<void, T>): T {
  for (;;) { const s = steps.next(); if (s.done) return s.value as T; }
}
/** Xuddi shu hisob, lekin boshqa so'rovlarni kuttirmasdan */
export async function runInTurns<T>(steps: Generator<void, T>): Promise<T> {
  const pause = pauser();
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value as T;
    const p = pause();
    if (p) await p;
  }
}

/** Natijasi faqat matnga bog'liq funksiya: bir xil sarlavha qayta hisoblanmaydi. Qaytgan obyekt o'zgartirilmasin */
export function memoText<T>(fn: (text: string) => T, max = 20_000): (text: string) => T {
  const seen = new Map<string, T>();
  return (text) => {
    if (seen.has(text)) return seen.get(text) as T;
    const v = fn(text);
    if (seen.size >= max) seen.clear();
    seen.set(text, v);
    return v;
  };
}

/**
 * Og'ir hisobning oxirgi natijasi: bir vaqtdagi so'rovlar bitta hisobni kutadi. `stale` bo'lsa, eskirgan natija darhol
 * qaytadi va yangisi orqada hisoblanadi.
 */
export function sharedResult<T>(make: () => Promise<T>, ttlMs: number) {
  let last: { at: number; value: T } | null = null;
  let job: Promise<T> | null = null;
  const start = () => (job ||= make().then((value) => { last = { at: Date.now(), value }; return value; }).finally(() => { job = null; }));
  return {
    async get(stale = false): Promise<T> {
      if (last && Date.now() - last.at < ttlMs) return last.value;
      const running = start();
      if (!last || !stale) return running;
      running.catch((e: any) => console.warn('[hisob] yangilanmadi:', e?.message));
      return last.value;
    },
  };
}
