import crypto from 'crypto';

const N = 16384;

/** scrypt$N$salt$hash formatidagi xesh */
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(plain), salt, 64, { N, r: 8, p: 1 });
  return `scrypt$${N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(plain: string, stored: string | null | undefined): boolean {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, nStr, saltB64, hashB64] = stored.split('$');
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(String(plain), Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(nStr) || N, r: 8, p: 1,
  });
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
