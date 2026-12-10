/**
 * Umumiy PostgreSQL ulanishi va migratsiya (CommonJS) — bot va skriptlar uchun.
 * Next.js tomoni src/lib/db.ts dan foydalanadi (xuddi shu DATABASE_URL).
 */
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

let pool = null;

function getDatabaseUrl() {
  const url = (process.env.DATABASE_URL || '').trim().replace(/^["']|["']$/g, '');
  if (!url) throw new Error('DATABASE_URL .env faylida sozlanmagan');
  return url;
}

function getPool() {
  if (!pool) {
    pool = new Pool({ connectionString: getDatabaseUrl(), max: Number(process.env.PG_POOL_MAX || 5) });
    pool.on('error', (err) => console.error('[pg pool]', err.message));
  }
  return pool;
}

async function closePool() {
  if (pool) { await pool.end(); pool = null; }
}

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

/** db/migrations/*.sql ni tartib bilan, har birini bitta tranzaksiyada va faqat bir marta qo'llaydi */
async function runMigrations(log = console.log) {
  const client = await getPool().connect();
  try {
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    const applied = [];
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
        await client.query('COMMIT');
        applied.push(f);
        log(`[migrate] qo'llandi: ${f}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`Migratsiya ${f} xatosi: ${e.message}`);
      }
    }
    if (applied.length === 0) log('[migrate] yangi migratsiya yo\'q');
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock(727001)').catch(() => {});
    client.release();
  }
}

module.exports = { getPool, closePool, runMigrations, getDatabaseUrl };
