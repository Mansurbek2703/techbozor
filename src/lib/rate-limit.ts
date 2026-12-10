/**
 * Oddiy xotiradagi rate limit (har bir PM2 worker uchun alohida). Pullik AI endpointlarini
 * bitta manzildan suiiste'mol qilishdan himoya qiladi.
 */
const g = globalThis as any;
const buckets: Map<string, number[]> = (g.__rate_buckets__ ||= new Map());

export function clientKey(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for') || '';
  return fwd.split(',')[0].trim() || request.headers.get('x-real-ip') || 'local';
}

/** true — ruxsat; false — limitdan oshdi */
export function rateLimit(name: string, request: Request, limit: number, windowMs: number): boolean {
  const k = `${name}:${clientKey(request)}`;
  const now = Date.now();
  const arr = (buckets.get(k) || []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) {
    buckets.set(k, arr);
    return false;
  }
  arr.push(now);
  buckets.set(k, arr);
  if (buckets.size > 20000) buckets.delete(buckets.keys().next().value as string);
  return true;
}
