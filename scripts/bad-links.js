#!/usr/bin/env node
/**
 * AI topgan takliflardan qaysilari turkum sahifasiga yoki boshqa mahsulotga olib borishini sanaydi. FAQAT O'QIYDI.
 *   node scripts/bad-links.js            — hamma do'konlar bo'yicha
 * Oxirida do'kon kartochkasidan o'qilgan takliflar tekshirilmay qolgani ham tasdiqlanadi.
 */
require('./load-env')();
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { Pool } = require('pg');

const root = path.join(__dirname, '..');
const out = path.join(root, '.test-build', 'bad-links');
const js = path.join(out, 'js');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (id, ...rest) { return resolve.call(this, id.startsWith('@/') ? path.join(js, id.slice(2)) : id, ...rest); };

function load() {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { outDir: js, rootDir: path.join(root, 'src'), module: 'commonjs', target: 'es2020', skipLibCheck: true, esModuleInterop: true, resolveJsonModule: true, jsx: 'react-jsx', baseUrl: root, paths: { '@/*': ['src/*'] }, typeRoots: [path.join(root, 'node_modules', '@types')] },
    files: [path.join(root, 'src', 'lib', 'offer-link.ts')],
  }));
  execFileSync(process.execPath, [path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', path.join(out, 'tsconfig.json')], { stdio: 'pipe' });
  return require(path.join(js, 'lib', 'offer-link.js'));
}

async function main() {
  const { badOfferLink } = load();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, options: '-c default_transaction_read_only=on' });
  const { rows } = await pool.query("SELECT title, url, price, ai_found FROM catalog_offers WHERE url <> '' ORDER BY id");
  await pool.end();
  const kinds = { listing: new Map(), other: new Map() };
  let shopOffers = 0;
  for (const r of rows) {
    const kind = badOfferLink({ url: r.url, title: r.title, aiFound: r.ai_found });
    if (!kind) continue;
    if (!r.ai_found) shopOffers++;
    let host = 'xato manzil';
    try { host = new URL(r.url).hostname.replace(/^www\./, ''); } catch { /* manzil o'qilmadi */ }
    kinds[kind].set(host, [...(kinds[kind].get(host) || []), r]);
  }
  console.log(`Havolali takliflar: ${rows.length}, shundan AI topgani: ${rows.filter((r) => r.ai_found).length}`);
  for (const [kind, name, examples] of [['listing', 'Turkum, brend yoki maqola sahifasi', 5], ['other', 'Boshqa mahsulot sahifasi', 100]]) {
    const shops = [...kinds[kind]].sort((a, b) => b[1].length - a[1].length);
    console.log(`\n${name}: ${shops.reduce((n, [, l]) => n + l.length, 0)}`);
    for (const [host, list] of shops) {
      console.log(` ${list.length} — ${host}`);
      for (const r of list.slice(0, examples)) console.log(`     ${r.title.slice(0, 70)} → ${r.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 110)}`);
    }
  }
  console.log(`\nDo‘kon kartochkasidan o‘qilgan takliflardan chiqarilgani: ${shopOffers} (0 bo‘lishi kerak)`);
}
main().catch((e) => { console.error('Xato:', e.message); process.exit(1); });
