#!/usr/bin/env node
/**
 * Bozor bazasidagi maishiy texnikaning texnik parametrlarini do'kon sahifalaridan to'ldirish. AI API ishlatilmaydi.
 * Ishlab turgan ilovaning ichki manzilini chaqiradi.
 *
 *   node scripts/fill-specs.js                      # hamma modellar (to'lganlari o'tkazib yuboriladi, to'xtasa qayta ishga tushirish mumkin)
 *   node scripts/fill-specs.js --limit 100          # faqat birinchi 100 ta model (sinov)
 *   node scripts/fill-specs.js --status             # nechta to'lgan, nechta qolgan
 *   node scripts/fill-specs.js --left qolgan.json   # to'lmagan modellar ro'yxatini faylga yozish
 * --force  to'lgan modellarni ham qayta o'qiydi
 */
require('./load-env')();
const crypto = require('crypto');
const fs = require('fs');

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const next = process.argv[i + 1];
  return next === undefined || next.startsWith('--') ? true : next;
};
const BASE = (process.env.INTERNAL_APP_URL || `http://127.0.0.1:${process.env.IQ_PORT || process.env.PORT || 3000}`).replace(/\/+$/, '');
const TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim().replace(/^["']|["']$/g, '');
if (!TOKEN) {
  console.error('TELEGRAM_BOT_TOKEN sozlanmagan (ichki kalit shundan hisoblanadi)');
  process.exit(1);
}
const KEY = crypto.createHmac('sha256', 'arzon-oling-cron-v1').update(TOKEN).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(body) {
  const res = await fetch(`${BASE}/api/specs/fill`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-cron-key': KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || !json.success) throw new Error(`HTTP ${res.status} ${(json && json.error) || ''}`.trim());
  return json;
}
async function status() {
  const s = await call({ action: 'status' });
  console.log(`Model: ${s.count.total} · to‘liq: ${s.count.enough} · qisman (4+ qator): ${s.count.partial} · deyarli bo‘sh: ${s.count.empty}`);
  const file = arg('left');
  if (file && file !== true) {
    fs.writeFileSync(file, JSON.stringify(s.left));
    console.log(`${s.left.length} ta qolgan model yozildi: ${file}`);
  }
}
async function main() {
  if (arg('status') || arg('left')) return status();
  const STEP = 5;
  const hosts = {};
  let offset = 0;
  let total = Infinity;
  let failures = 0;
  while (offset < Math.min(total, Number(arg('limit', Infinity)))) {
    let r;
    try {
      r = await call({ action: 'step', offset, limit: STEP, force: Boolean(arg('force')) });
      failures = 0;
    } catch (e) {
      console.warn(`${offset}: ${e.message}`);
      if (++failures >= 5) throw new Error('ketma-ket 5 ta xato, to‘xtatildi');
      await sleep(8000);
      continue;
    }
    total = r.total;
    let fetched = 0;
    for (const [h, v] of Object.entries(r.hosts)) {
      const x = (hosts[h] ||= { pages: 0, read: 0, closed: 0, other: 0, few: 0 });
      for (const k of Object.keys(x)) x[k] += v[k] || 0; fetched += v.pages;
    }
    offset += STEP;
    if (offset % 100 === 0) console.log(`${Math.min(offset, total)}/${total}`);
    if (fetched) await sleep(600); // do'kon saytlariga yuklamani kamaytirish
  }
  console.log('Do‘konlar (sahifa / o‘qildi; ochilmadi, boshqa buyum, parametri kam):');
  for (const [h, v] of Object.entries(hosts).sort((a, b) => b[1].pages - a[1].pages)) console.log(`  ${h}: ${v.pages} / ${v.read}; ${v.closed}, ${v.other}, ${v.few}`);
  await status();
}
main().catch((e) => { console.error('XATO:', e.message); process.exit(1); });
