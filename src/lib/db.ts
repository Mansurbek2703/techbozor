import { Pool, PoolClient, QueryResultRow } from 'pg';

/**
 * Next.js jarayoni uchun yagona PostgreSQL pool (dev hot-reload da takrorlanmasligi uchun globalThis da).
 * DATABASE_URL faqat chaqiruv vaqtida o'qiladi — `next build` bazasiz ham o'tadi.
 */
const g = globalThis as unknown as { __iqPgPool?: Pool };

export function getPool(): Pool {
  if (!g.__iqPgPool) {
    const url = (process.env.DATABASE_URL || '').trim().replace(/^["']|["']$/g, '');
    if (!url) throw new Error('DATABASE_URL .env faylida sozlanmagan');
    g.__iqPgPool = new Pool({ connectionString: url, max: Number(process.env.PG_POOL_MAX || 10) });
    g.__iqPgPool.on('error', (err) => console.error('[pg pool]', err.message));
  }
  return g.__iqPgPool;
}

export async function query<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await getPool().query<T>(text, params as any[]);
  return res.rows;
}

export async function tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function pingDb(): Promise<{ ok: boolean; error?: string }> {
  try {
    await query('SELECT 1');
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}
