import crypto from 'crypto';

/** Kriptografik tasodifiy ID: PREFIX-XXXXXXXX (16^8 ≈ 4.3 mlrd variant) */
export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}
