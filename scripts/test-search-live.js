#!/usr/bin/env node
/**
 * Jonli qidiruv testi (internet + PostgreSQL kerak): provayderlar zanjiri, soxta kafolat yo'qligi, price_history yozuvi.
 *   DATABASE_URL=... node scripts/test-search-live.js
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { Pool } = require('pg');

const root = path.join(__dirname, '..');
const out = path.join(root, '.test-build');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const tsconfig = path.join(out, 'tsconfig.json');
fs.writeFileSync(tsconfig, JSON.stringify({
  compilerOptions: {
    outDir: path.join(out, 'js'), rootDir: path.join(root, 'src'), module: 'commonjs', target: 'es2020', skipLibCheck: true,
    esModuleInterop: true, jsx: 'react-jsx', baseUrl: root, paths: { '@/*': ['src/*'] }, typeRoots: [path.join(root, 'node_modules', '@types')],
  },
  files: ['serpapi', 'storage', 'circuit-breaker', 'db', 'ids', 'password', 'categories'].map((f) => path.join(root, 'src', 'lib', `${f}.ts`)),
}));
execFileSync(process.execPath, [path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', tsconfig], { stdio: 'inherit' });

(async () => {
  const serp = require(path.join(out, 'js', 'lib', 'serpapi.js'));
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let failed = 0;
  const check = (name, cond, info = '') => { console.log(`  ${cond ? '✓' : '✗'} ${name} ${info}`); if (!cond) failed++; };

  for (const q of ['samsung muzlatgich', 'artel konditsioner', 'kir yuvish mashinasi']) {
    const t = Date.now();
    const items = await serp.searchLocalProducts(q, undefined, 'Toshkent shahri');
    const stores = new Set(items.map((i) => i.source));
    console.log(`\n"${q}": ${items.length} ta natija, ${stores.size} do'kon, ${Date.now() - t} ms — ${[...stores].slice(0, 6).join(', ')}`);
    check('natija bor', items.length > 0);
    check('soxta "12 oy" kafolat yo‘q', !items.some((i) => /12 oy/i.test(`${i.warranty || ''} ${(i.badges || []).join(' ')} ${i.snippet || ''}`)));
    check('har birida narx > 0', items.every((i) => (i.priceNumber || 0) > 0));
  }
  // Provayder yiqilsa/osilsa zanjir davom etadi
  serp.SEARCH_PROVIDERS.push(
    { name: 'broken', timeoutMs: 1000, enabled: () => true, run: async () => { throw new Error('test: provayder yiqildi'); } },
    { name: 'hanging', timeoutMs: 800, enabled: () => true, run: () => new Promise(() => {}) },
  );
  const t2 = Date.now();
  const res2 = await serp.searchLocalProducts('artel televizor', undefined, 'Samarqand');
  check('yiqilgan va osilgan provayder bilan ham natija bor', res2.length > 0, `(${res2.length} ta, ${Date.now() - t2} ms)`);
  check('osilgan provayder timeout bilan uzildi (< 8 s)', Date.now() - t2 < 8000);
  serp.SEARCH_PROVIDERS.splice(-2, 2);

  await new Promise((r) => setTimeout(r, 1500)); // recordPrices fon yozuvi tugashi uchun
  const ph = await pool.query(`SELECT count(*)::int n, count(DISTINCT source)::int s FROM price_history WHERE observed_on = CURRENT_DATE`);
  check('price_history ga real nuqtalar yozildi', ph.rows[0].n > 0, `(${ph.rows[0].n} nuqta, ${ph.rows[0].s} manba)`);
  const snap0 = require(path.join(out, 'js', 'lib', 'circuit-breaker.js')).getBreakerSnapshot();
  check('breaker yiqilishlarni hisobladi', snap0['search:broken']?.totalFailures === 1 && snap0['search:hanging']?.totalFailures === 1);
  const { getBreakerSnapshot } = require(path.join(out, 'js', 'lib', 'circuit-breaker.js'));
  console.log('\nbreaker holati:', JSON.stringify(Object.fromEntries(Object.entries(getBreakerSnapshot()).map(([k, v]) => [k, { open: v.open, fails: v.totalFailures, calls: v.totalCalls }]))));
  await pool.end();
  const storage = require(path.join(out, 'js', 'lib', 'storage.js'));
  await require(path.join(out, 'js', 'lib', 'db.js')).getPool().end().catch(() => {});
  console.log(failed ? `\n${failed} ta tekshiruv yiqildi` : '\nhammasi o‘tdi');
  process.exit(failed ? 1 : 0);
})();
