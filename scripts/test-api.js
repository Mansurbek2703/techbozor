#!/usr/bin/env node
/**
 * Uchidan-uchiga API testlari: ishlab turgan `next start` + haqiqiy PostgreSQL kerak.
 *   BASE_URL=http://127.0.0.1:3100 DATABASE_URL=... TELEGRAM_BOT_TOKEN=... ADMIN_TELEGRAM_IDS=... node scripts/test-api.js
 * Telegram xabarlari soxta token bilan rad etiladi — bu testga ta'sir qilmaydi.
 */
const crypto = require('crypto');
const assert = require('assert');
const { Pool } = require('pg');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:3100').replace(/\/$/, '');
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const ADMIN_ID = (process.env.ADMIN_TELEGRAM_IDS || '').split(',')[0];
assert(TOKEN && ADMIN_ID && process.env.DATABASE_URL, 'TELEGRAM_BOT_TOKEN, ADMIN_TELEGRAM_IDS, DATABASE_URL kerak');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

function adminToken(id = ADMIN_ID, ttlMs = 3600e3) {
  const payload = `${id}.${Date.now() + ttlMs}`;
  return `${payload}.${crypto.createHmac('sha256', TOKEN).update(payload).digest('hex')}`;
}
/** Telegram WebApp initData ni haqiqiy algoritm bilan imzolash */
function initData(userId, { ageSec = 0, first_name = 'Test' } = {}) {
  const p = new URLSearchParams();
  p.set('auth_date', String(Math.floor(Date.now() / 1000) - ageSec));
  p.set('query_id', 'AAtest');
  p.set('user', JSON.stringify({ id: Number(userId), first_name, username: `u${userId}` }));
  const dcs = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  p.set('hash', crypto.createHmac('sha256', secret).update(dcs).digest('hex'));
  return p.toString();
}
async function api(method, path, body, headers = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
const ADMIN = () => ({ 'x-admin-token': adminToken() });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const uniq = crypto.randomBytes(3).toString('hex');

test('so‘rov faqat maishiy texnikaga qabul qilinadi', async () => {
  const tgId = '900000009';
  await pool.query(`INSERT INTO tg_users (tg_id, phone) VALUES ($1, '+998900000009') ON CONFLICT (tg_id) DO UPDATE SET phone = EXCLUDED.phone`, [tgId]);
  const headers = { 'x-telegram-init-data': initData(tgId) };
  for (const productTitle of ['Smartfon Samsung Galaxy A16', 'Perchatka XL', 'Diversey muzlatgich tozalash vositasi']) {
    const r = await api('POST', '/api/requests', { productTitle }, headers);
    assert.strictEqual(r.status, 400, productTitle);
    assert.strictEqual(r.json.code, 'NOT_APPLIANCE');
  }
  // Maishiy texnika bu tekshiruvdan o'tadi va keyingisida (hudud) to'xtaydi
  const ok = await api('POST', '/api/requests', { productTitle: 'Muzlatgich Artel HD 276' }, headers);
  assert.strictEqual(ok.json.error, 'Viloyatni tanlang');
});

// ---------------- 1-bosqich: PostgreSQL ----------------
test('health: baza ulangan', async () => {
  const r = await api('GET', '/api/health');
  assert.strictEqual(r.status, 200, JSON.stringify(r.json));
  assert.strictEqual(r.json.checks.database, true);
});

test('categories: bazadan o‘qiladi', async () => {
  const r = await api('GET', '/api/categories');
  assert.strictEqual(r.json.success, true);
  assert(r.json.data.length >= 7);
});

test('requests: yaratish → ID kriptografik, bazada bor, admin ro‘yxatida ko‘rinadi', async () => {
  const r = await api('POST', '/api/requests', {
    buyerName: `Test ${uniq}`, buyerPhone: '+998900000001', productTitle: `Muzlatgich <b>${uniq}</b>`, region: 'Samarqand',
  });
  assert.strictEqual(r.json.success, true, JSON.stringify(r.json));
  assert.match(r.json.data.id, /^REQ-[0-9A-F]{8}$/);
  const db = await pool.query('SELECT status FROM requests WHERE id=$1', [r.json.data.id]);
  assert.strictEqual(db.rows[0].status, 'active');
  const list = await api('GET', '/api/requests?region=Samarqand', undefined, ADMIN());
  assert(list.json.data.some((x) => x.id === r.json.data.id));
  assert(list.json.data.every((x) => x.region === 'Samarqand'));
});

test('parallel yozuvlar yo‘qolmaydi (lost update yo‘q): 40 ta talab + 40 ta kontakt bir vaqtda', async () => {
  const before = (await pool.query('SELECT count(*)::int n FROM requests')).rows[0].n;
  const reqs = Array.from({ length: 40 }, (_, i) =>
    api('POST', '/api/requests', { buyerPhone: `+9989100${String(i).padStart(5, '0')}`, productTitle: `Muzlatgich Par ${uniq} ${i}` }));
  const contacts = Array.from({ length: 40 }, (_, i) =>
    api('POST', '/api/user/contact', { phone: `+99893${i}` }, { 'x-telegram-init-data': initData(`77${uniq.replace(/\D/g, '1')}${i}`) }));
  const res = await Promise.all([...reqs, ...contacts]);
  assert(res.every((r) => r.json && r.json.success), 'hammasi success');
  const after = (await pool.query('SELECT count(*)::int n FROM requests')).rows[0].n;
  assert.strictEqual(after - before, 40);
  const tg = await pool.query(`SELECT count(*)::int n FROM tg_users WHERE tg_id LIKE $1`, [`77${uniq.replace(/\D/g, '1')}%`]);
  assert.strictEqual(tg.rows[0].n, 40);
});

test('seller register: parol scrypt xesh bilan saqlanadi, javobda parol yo‘q', async () => {
  const login = `shop_${uniq}`;
  const r = await api('POST', '/api/seller/auth', {
    action: 'register', login, password: 'Sir-parol-123', shopName: 'Test Shop', phone: '+998901112233', regions: ['Samarqand'],
  });
  assert.strictEqual(r.json.success, true, JSON.stringify(r.json));
  assert(!('password' in r.json.data));
  const row = (await pool.query('SELECT password_hash FROM sellers WHERE login=$1', [login])).rows[0];
  assert.match(row.password_hash, /^scrypt\$/);
  assert(!row.password_hash.includes('Sir-parol-123'));
  const dup = await api('POST', '/api/seller/auth', {
    action: 'register', login: login.toUpperCase(), password: 'boshqa-parol-1', shopName: 'X', phone: '1', regions: ['Samarqand'],
  });
  assert.strictEqual(dup.status, 409);
});

test('seller login: to‘g‘ri parol kiradi, noto‘g‘ri rad etiladi', async () => {
  const ok = await api('POST', '/api/seller/auth', { action: 'login', login: `shop_${uniq}`, password: 'Sir-parol-123' });
  assert.strictEqual(ok.json.success, true);
  const bad = await api('POST', '/api/seller/auth', { action: 'login', login: `shop_${uniq}`, password: 'xato' });
  assert.strictEqual(bad.status, 401);
});

test('admin send-offer: taklif va talab holati bitta tranzaksiyada', async () => {
  const r = await api('POST', '/api/requests', { buyerPhone: '+998900000002', productTitle: `Konditsioner ${uniq}` });
  const id = r.json.data.id;
  const s = await api('POST', '/api/admin/send-offer', { requestId: id, offerPrice: '4 500 000', message: 'test' }, ADMIN());
  assert.strictEqual(s.json.success, true, JSON.stringify(s.json));
  const st = await pool.query('SELECT status FROM requests WHERE id=$1', [id]);
  assert.strictEqual(st.rows[0].status, 'fulfilled');
  const off = await pool.query('SELECT price FROM offers WHERE request_id=$1', [id]);
  assert.strictEqual(Number(off.rows[0].price), 4500000);
});

test('admin endpointlari tokensiz yopiq', async () => {
  for (const p of ['/api/admin/stats', '/api/admin/sellers', '/api/admin/sms', '/api/requests']) {
    const r = await api('GET', p);
    assert.strictEqual(r.status, 403, p);
  }
  const ok = await api('GET', '/api/admin/stats', undefined, ADMIN());
  assert.strictEqual(ok.json.success, true);
  assert(ok.json.data.totalRequests >= 42);
});

test('bot: sessiya va offset bazada saqlanadi; bitta Telegram akkaunt — bitta sotuvchi', async () => {
  const store = require('../db/bot-store');
  const chat = `88${Date.now()}`;
  assert.deepStrictEqual(await store.getSession(chat), { step: 'IDLE' });
  await store.setSession(chat, { step: 'AWAITING_SHOP', ownerName: 'Ali' });
  assert.strictEqual((await store.getSession(chat)).ownerName, 'Ali');
  await store.deleteSession(chat);
  assert.strictEqual((await store.getSession(chat)).step, 'IDLE');
  const off = Math.floor(Math.random() * 1e9);
  await store.setOffset(off);
  assert.strictEqual(await store.getOffset(), off);
  const s = { telegramId: chat, shopName: 'Bot Shop', ownerName: 'Ali', phone: '+998', regions: ['Navoiy'], categories: ['tv'] };
  const [a, b] = await Promise.all([store.createTelegramSeller(s), store.createTelegramSeller(s)]);
  assert.strictEqual([a, b].filter(Boolean).length, 1, 'faqat bittasi yaratilishi kerak');
  assert((await store.getSellerByTelegramId(chat)).id);
  await require('../db').closePool();
});

// ---------------- 2-bosqich: narx tarixi ----------------
test('price-history: faqat real nuqtalar, kunlik eng past narx', async () => {
  const key = `test mahsulot ${uniq}`;
  await pool.query(`INSERT INTO price_history (product_key,title,source,price,observed_on,observed_at) VALUES
    ($1,$1,'Olcha',5000000,CURRENT_DATE-2,now()-interval '2 days'),
    ($1,$1,'Asaxiy',4800000,CURRENT_DATE-2,now()-interval '2 days'),
    ($1,$1,'Olcha',4900000,CURRENT_DATE-1,now()-interval '1 day'),
    ($1,$1,'Olcha',4700000,CURRENT_DATE,now())`, [key]);
  const r = await api('GET', `/api/price-history?q=${encodeURIComponent(key)}`);
  assert.strictEqual(r.json.success, true);
  assert.deepStrictEqual(r.json.data.daily.map((d) => d.price), [4800000, 4900000, 4700000]);
  const empty = await api('GET', `/api/price-history?q=${encodeURIComponent('mavjud emas ' + uniq)}`);
  assert.strictEqual(empty.json.data.daily.length, 0);
});

// ---------------- 3-bosqich: sotuvchi API va xavfsizlik ----------------
const tgSellerId = String(5000000000 + Math.floor(Math.random() * 1e8));
let sellerTok = null, sellerId = null, otherTok = null;

test('xavfsizlik: telegram_login raw tgId bilan ishlamaydi, faqat imzolangan initData bilan', async () => {
  const store = require('../db/bot-store');
  await store.createTelegramSeller({ telegramId: tgSellerId, shopName: 'TG Shop', ownerName: 'Vali', phone: '+998935554433', regions: ['Samarqand'], categories: ['fridge'] });
  const raw = await api('POST', '/api/seller/auth', { action: 'telegram_login', telegramId: tgSellerId });
  assert.strictEqual(raw.status, 401, 'raw tgId rad etilishi kerak');
  const old = await api('POST', '/api/seller/auth', { action: 'telegram_login', initData: initData(tgSellerId, { ageSec: 2 * 86400 }) });
  assert.strictEqual(old.status, 401, 'eskirgan initData rad etilishi kerak');
  const forged = initData(tgSellerId).replace(/hash=[0-9a-f]+/, 'hash=' + 'a'.repeat(64));
  assert.strictEqual((await api('POST', '/api/seller/auth', { action: 'telegram_login', initData: forged })).status, 401);
  const ok = await api('POST', '/api/seller/auth', { action: 'telegram_login', initData: initData(tgSellerId) });
  assert.strictEqual(ok.json.success, true, JSON.stringify(ok.json));
  assert(ok.json.token);
  sellerTok = ok.json.token; sellerId = ok.json.data.id;
  const other = await api('POST', '/api/seller/auth', { action: 'login', login: `shop_${uniq}`, password: 'Sir-parol-123' });
  otherTok = other.json.token;
});

test('xavfsizlik: seller/products tokensiz/soxta token bilan yopiq; sellerId tanadan emas tokendan', async () => {
  assert.strictEqual((await api('GET', '/api/seller/products')).status, 401);
  assert.strictEqual((await api('POST', '/api/seller/products', { name: 'x', price: 5000 }, { 'x-seller-token': `${sellerId}.9999999999999.${'0'.repeat(64)}` })).status, 401);
  const add = await api('POST', '/api/seller/products', { sellerId: 'SEL-BOSHQA', name: `Muzlatgich LG ${uniq}`, price: '6 200 000', category: 'fridge' }, { 'x-seller-token': sellerTok });
  assert.strictEqual(add.json.success, true, JSON.stringify(add.json));
  assert.strictEqual(add.json.data.sellerId, sellerId);
  const del = await api('DELETE', `/api/seller/products?productId=${add.json.data.id}&sellerId=${sellerId}`, undefined, { 'x-seller-token': otherTok });
  assert.strictEqual(del.status, 404, 'boshqa sotuvchi o‘chira olmasligi kerak');
  const still = await pool.query('SELECT 1 FROM seller_products WHERE id=$1', [add.json.data.id]);
  assert.strictEqual(still.rowCount, 1);
});

test('xavfsizlik: user/contact — begona tgId telefoni o‘qilmaydi/yozilmaydi', async () => {
  const victim = `66${Date.now()}`;
  await api('POST', '/api/user/contact', { phone: '+998977777777' }, { 'x-telegram-init-data': initData(victim) });
  const anon = await api('GET', `/api/user/contact?tgId=${victim}`);
  assert.strictEqual(anon.status, 401);
  assert(!JSON.stringify(anon.json).includes('977777777'));
  const attacker = await api('GET', `/api/user/contact?tgId=${victim}`, undefined, { 'x-telegram-init-data': initData('12345') });
  assert(!JSON.stringify(attacker.json).includes('977777777'), 'tgId parametri e’tiborsiz qolishi kerak');
  await api('POST', '/api/user/contact', { tgId: victim, phone: '+998000000000' }, { 'x-telegram-init-data': initData('12345') });
  const row = await pool.query('SELECT phone FROM tg_users WHERE tg_id=$1', [victim]);
  assert.strictEqual(row.rows[0].phone, '+998977777777');
});

let ownedReqId = null;
const buyerTg = String(4000000000 + Math.floor(Math.random() * 1e8));
test('xavfsizlik: requests — telegramUserId faqat initData dan; telefon faqat egasiga; PATCH faqat egasi', async () => {
  const spoof = await api('POST', '/api/requests', { buyerPhone: '+998901111111', productTitle: 'Muzlatgich Spoof', telegramUserId: '999' });
  const sp = await pool.query('SELECT telegram_user_id FROM requests WHERE id=$1', [spoof.json.data.id]);
  assert.strictEqual(sp.rows[0].telegram_user_id, null);

  const r = await api('POST', '/api/requests', { buyerName: 'Ali Valiyev', buyerPhone: '+998902223344', productTitle: `Muzlatgich ${uniq}`, region: 'Samarqand', category: 'fridge' },
    { 'x-telegram-init-data': initData(buyerTg) });
  ownedReqId = r.json.data.id;
  assert.strictEqual(r.json.data.telegramUserId, buyerTg);
  const pub = await api('GET', `/api/requests/${ownedReqId}`);
  assert.strictEqual(pub.json.data.request.buyerPhone, '');
  assert(!JSON.stringify(pub.json).includes('902223344'));
  const own = await api('GET', `/api/requests/${ownedReqId}`, undefined, { 'x-telegram-init-data': initData(buyerTg) });
  assert.strictEqual(own.json.data.request.buyerPhone, '+998902223344');
  assert.strictEqual((await api('PATCH', `/api/requests/${ownedReqId}`, { status: 'closed' })).status, 403);
  assert.strictEqual((await api('PATCH', `/api/requests/${ownedReqId}`, { status: 'closed' }, { 'x-telegram-init-data': initData('777') })).status, 403);
});

test('sotuvchi: /api/seller/requests — mos talablar kontaktsiz, biriktirilganda kontakt bilan', async () => {
  const r = await api('GET', '/api/seller/requests', undefined, { 'x-seller-token': sellerTok });
  assert.strictEqual(r.json.success, true, JSON.stringify(r.json));
  const mine = r.json.data.matching.find((x) => x.id === ownedReqId);
  assert(mine, 'Samarqand/fridge talabi ko‘rinishi kerak');
  assert.strictEqual(mine.buyerPhone, '');
  assert(!JSON.stringify(r.json).includes('902223344'));
  assert(r.json.data.matching.every((x) => x.region === 'Samarqand'));
  const asg = await api('POST', '/api/admin/assign-seller', { requestId: ownedReqId, sellerId }, ADMIN());
  assert.strictEqual(asg.json.success, true, JSON.stringify(asg.json));
  const r2 = await api('GET', '/api/seller/requests', undefined, { 'x-seller-token': sellerTok });
  const a = r2.json.data.assigned.find((x) => x.id === ownedReqId);
  assert.strictEqual(a.buyerPhone, '+998902223344');
});

test('sotuvchi: offers — tokensiz 401, hududdan tashqari 403, sotuvchi ma’lumoti bazadan', async () => {
  assert.strictEqual((await api('POST', '/api/offers', { requestId: ownedReqId, productName: 'x', price: 5000000 })).status, 401);
  const far = await api('POST', '/api/requests', { buyerPhone: '+998903334455', productTitle: 'Konditsioner Uzoq', region: 'Xorazm' });
  const f = await api('POST', '/api/offers', { requestId: far.json.data.id, productName: 'LG', price: 5000000 }, { 'x-seller-token': sellerTok });
  assert.strictEqual(f.status, 403);
  const ok = await api('POST', '/api/offers', { requestId: ownedReqId, productName: 'LG GC-B509', price: '5 900 000', sellerShopName: 'SOXTA', sellerPhone: '+0000' }, { 'x-seller-token': sellerTok });
  assert.strictEqual(ok.json.success, true, JSON.stringify(ok.json));
  assert.strictEqual(ok.json.data.sellerShopName, 'TG Shop');
  assert.strictEqual(ok.json.data.sellerPhone, '+998935554433');
  assert.strictEqual((await api('PATCH', '/api/offers', { offerId: ok.json.data.id, status: 'accepted' })).status, 403);
  const own = await api('PATCH', '/api/offers', { offerId: ok.json.data.id, status: 'accepted' }, { 'x-telegram-init-data': initData(buyerTg) });
  assert.strictEqual(own.json.success, true);
  const pub = await api('GET', `/api/requests/${ownedReqId}`);
  assert.strictEqual(pub.json.data.offers[0].sellerPhone, '', 'sotuvchi telefoni ochiq ko‘rinmasligi kerak');
});

test('xavfsizlik: bloklangan sotuvchi tokeni darhol ishlamaydi', async () => {
  await api('PATCH', '/api/admin/sellers', { sellerId }, ADMIN());
  const r = await api('GET', '/api/seller/products', undefined, { 'x-seller-token': sellerTok });
  assert.strictEqual(r.status, 403);
  await api('PATCH', '/api/admin/sellers', { sellerId }, ADMIN());
  assert.strictEqual((await api('GET', '/api/seller/products', undefined, { 'x-seller-token': sellerTok })).status, 200);
});

test('xavfsizlik: categories POST/DELETE adminsiz yopiq', async () => {
  assert.strictEqual((await api('POST', '/api/categories', { id: 'hack', name: 'Hack' })).status, 403);
  assert.strictEqual((await api('DELETE', '/api/categories?id=tv')).status, 403);
});

(async () => {
  let passed = 0, failed = 0;
  const only = process.env.TEST_ONLY;
  for (const [name, fn] of tests) {
    if (only && !name.includes(only)) continue;
    try { await fn(); passed++; console.log(`  ✓ ${name}`); }
    catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message}`); }
  }
  await pool.end();
  console.log(`\n${passed} o'tdi, ${failed} yiqildi`);
  process.exit(failed ? 1 : 0);
})();
