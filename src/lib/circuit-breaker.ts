/**
 * Oddiy circuit breaker: provayder ketma-ket N marta yiqilsa, ma'lum muddat chaqirilmaydi
 * (so'rovlar osilib qolmasligi va zanjir darhol keyingi provayderga o'tishi uchun).
 * Muddat o'tgach bitta sinov so'roviga ruxsat beriladi (half-open).
 *
 * Holat jarayon xotirasida saqlanadi — PM2 cluster rejimida har bir worker o'z holatiga ega,
 * bu breaker uchun yetarli (har worker mustaqil ravishda tez o'rganadi).
 */

interface BreakerState {
  failures: number;
  openedAt: number;
  lastError: string;
  totalCalls: number;
  totalFailures: number;
}

const FAILURE_THRESHOLD = 3;
const OPEN_DURATION_MS = 60_000;

const globalKey = '__iqtisodchi_breakers__';
const store: Map<string, BreakerState> =
  (globalThis as any)[globalKey] || ((globalThis as any)[globalKey] = new Map<string, BreakerState>());

function getState(name: string): BreakerState {
  let st = store.get(name);
  if (!st) {
    st = { failures: 0, openedAt: 0, lastError: '', totalCalls: 0, totalFailures: 0 };
    store.set(name, st);
  }
  return st;
}

export function isBreakerOpen(name: string, now: number = Date.now()): boolean {
  const st = getState(name);
  if (st.failures < FAILURE_THRESHOLD) return false;
  // Muddat o'tgan bo'lsa half-open: bitta sinovga ruxsat
  return now - st.openedAt < OPEN_DURATION_MS;
}

export function recordSuccess(name: string): void {
  const st = getState(name);
  st.totalCalls++;
  st.failures = 0;
  st.openedAt = 0;
  st.lastError = '';
}

export function recordFailure(name: string, error: unknown, now: number = Date.now()): void {
  const st = getState(name);
  st.totalCalls++;
  st.totalFailures++;
  st.failures++;
  st.lastError = String((error as any)?.message || error || 'unknown').slice(0, 200);
  if (st.failures >= FAILURE_THRESHOLD) {
    st.openedAt = now;
  }
}

/**
 * fn ni breaker orqali chaqiradi. Breaker ochiq bo'lsa yoki fn xato bersa `null` qaytaradi
 * (zanjir keyingi provayderga o'tishi uchun), hech qachon throw qilmaydi.
 * fn `null`/`undefined` qaytarsa bu ham muvaffaqiyatsizlik hisoblanadi.
 */
export async function withBreaker<T>(name: string, fn: () => Promise<T | null | undefined>): Promise<T | null> {
  if (isBreakerOpen(name)) return null;
  try {
    const result = await fn();
    if (result === null || result === undefined) {
      recordFailure(name, 'empty result');
      return null;
    }
    recordSuccess(name);
    return result;
  } catch (err) {
    recordFailure(name, err);
    return null;
  }
}

export function getBreakerSnapshot(): Record<string, { open: boolean; failures: number; lastError: string; totalCalls: number; totalFailures: number }> {
  const out: Record<string, any> = {};
  store.forEach((st, name) => {
    out[name] = {
      open: isBreakerOpen(name),
      failures: st.failures,
      lastError: st.lastError,
      totalCalls: st.totalCalls,
      totalFailures: st.totalFailures,
    };
  });
  return out;
}

/** Faqat testlar uchun */
export function resetBreakers(): void {
  store.clear();
}
