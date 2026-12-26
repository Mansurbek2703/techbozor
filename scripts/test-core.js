/**
 * Oflayn yadro testlari (tarmoq va baza kerak emas):
 *   - circuit breaker
 *   - LLM zanjiri (OpenAI -> Claude -> Gemini -> null), fetch soxtalashtiriladi
 *   - Telegram initData HMAC tekshiruvi va admin token
 * Ishga tushirish: npm run test:core
 */
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
// Loyiha ichida: kompilyatsiya qilingan modullar node_modules dagi paketlarni (masalan @anthropic-ai/sdk) topa olsin
fs.mkdirSync(path.join(root, '.test-build'), { recursive: true });
const build = fs.mkdtempSync(path.join(root, '.test-build', 'core-'));
const out = path.join(build, 'js', 'lib');
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
fs.writeFileSync(path.join(build, 'tsconfig.json'), JSON.stringify({
  compilerOptions: { outDir: path.join(build, 'js'), rootDir: path.join(root, 'src'), module: 'commonjs', target: 'es2020', skipLibCheck: true,
    esModuleInterop: true, resolveJsonModule: true, jsx: 'react-jsx', baseUrl: root, paths: { '@/*': ['src/*'] }, typeRoots: [path.join(root, 'node_modules', '@types')] },
  files: ['config', 'circuit-breaker', 'llm', 'admin-auth', 'specialties', 'districts', 'offer-privacy', 'search-quality', 'catalog'].map((f) => path.join(root, 'src', 'lib', `${f}.ts`)),
}));
execFileSync(process.execPath, [tsc, '-p', path.join(build, 'tsconfig.json')], { stdio: 'inherit' });
// Kompilyatsiya qilingan kodda '@/…' yo'llari shu papkaga qaratiladi
const Module = require('module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (id, ...rest) { return resolve.call(this, id.startsWith('@/') ? path.join(build, 'js', id.slice(2)) : id, ...rest); };

const breaker = require(path.join(out, 'circuit-breaker.js'));
const llm = require(path.join(out, 'llm.js'));
const auth = require(path.join(out, 'admin-auth.js'));

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

function mockFetch(handler) {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push(String(url));
    const r = await handler(String(url), init);
    // Haqiqiy Response: Anthropic SDK sarlavha va oqimni o'qiydi
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };
  return calls;
}
const openaiOk = (text) => ({ status: 200, body: { choices: [{ message: { content: text } }] } });
const claudeOk = (text) => ({
  status: 200,
  body: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } },
});
const geminiOk = (text) => ({ status: 200, body: { candidates: [{ content: { parts: [{ text }] } }] } });
const fail = { status: 500, body: { error: 'down' } };
const msgs = [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }];

function setKeys({ openai = 'sk-test', anthropic = 'ak-test', gemini = 'gem-key-1' } = {}) {
  process.env.OPENAI_API_KEY = openai;
  process.env.ANTHROPIC_API_KEY = anthropic;
  process.env.GEMINI_API_KEYS = gemini;
  process.env.GEMINI_API_KEY = '';
}

// ---------- circuit breaker ----------
test('breaker: 3 ta ketma-ket xatodan keyin ochiladi, 60s dan keyin half-open', async () => {
  breaker.resetBreakers();
  let n = 0;
  for (let i = 0; i < 3; i++) await breaker.withBreaker('x', async () => { n++; throw new Error('boom'); });
  assert.strictEqual(n, 3);
  assert.strictEqual(breaker.isBreakerOpen('x'), true);
  const r = await breaker.withBreaker('x', async () => { n++; return 'ok'; });
  assert.strictEqual(r, null, 'ochiq breaker fn ni chaqirmasligi kerak');
  assert.strictEqual(n, 3);
  assert.strictEqual(breaker.isBreakerOpen('x', Date.now() + 61_000), false);
});
test('breaker: muvaffaqiyat hisoblagichni nolga tushiradi', async () => {
  breaker.resetBreakers();
  await breaker.withBreaker('y', async () => { throw new Error('1'); });
  await breaker.withBreaker('y', async () => { throw new Error('2'); });
  assert.strictEqual(await breaker.withBreaker('y', async () => 'ok'), 'ok');
  await breaker.withBreaker('y', async () => { throw new Error('3'); });
  assert.strictEqual(breaker.isBreakerOpen('y'), false);
});
test('breaker: null natija xato hisoblanadi', async () => {
  breaker.resetBreakers();
  for (let i = 0; i < 3; i++) await breaker.withBreaker('z', async () => null);
  assert.strictEqual(breaker.isBreakerOpen('z'), true);
});

// ---------- LLM zanjiri ----------
test('llm: Claude (asosiy) ishlasa faqat Claude chaqiriladi', async () => {
  breaker.resetBreakers(); setKeys();
  const calls = mockFetch(() => claudeOk('salom'));
  const r = await llm.llmComplete({ messages: msgs });
  // Zanjirda birinchi bo'lib tez Claude modeli chaqiriladi
  assert.deepStrictEqual(r, { text: 'salom', provider: 'anthropic-fast' });
  assert.strictEqual(calls.length, 1);
  assert.ok(calls[0].includes('api.anthropic.com'));
});
test('llm: fast=false bo‘lsa tez model o‘tkazib yuboriladi, asosiy Claude chaqiriladi', async () => {
  breaker.resetBreakers(); setKeys();
  const calls = mockFetch(() => claudeOk('salom'));
  const r = await llm.llmComplete({ messages: msgs, fast: false });
  assert.deepStrictEqual(r, { text: 'salom', provider: 'anthropic' });
  assert.strictEqual(calls.length, 1);
});
test('llm: Claude yiqilsa OpenAI ga o‘tadi', async () => {
  breaker.resetBreakers(); setKeys();
  mockFetch((url) => (url.includes('anthropic') ? fail : openaiOk('openai javobi')));
  const r = await llm.llmComplete({ messages: msgs });
  assert.deepStrictEqual(r, { text: 'openai javobi', provider: 'openai' });
});
test('llm: Claude rad etsa (refusal) keyingi provayderga o‘tadi', async () => {
  breaker.resetBreakers(); setKeys();
  mockFetch((url) => (url.includes('anthropic') ? { status: 200, body: { ...claudeOk('').body, stop_reason: 'refusal', content: [] } } : openaiOk('o')));
  const r = await llm.llmComplete({ messages: msgs });
  assert.strictEqual(r.provider, 'openai');
});
test('llm: Claude va OpenAI yiqilsa Gemini ga o‘tadi', async () => {
  breaker.resetBreakers(); setKeys();
  mockFetch((url) => (url.includes('googleapis') ? geminiOk('gemini javobi') : fail));
  const r = await llm.llmComplete({ messages: msgs });
  assert.deepStrictEqual(r, { text: 'gemini javobi', provider: 'gemini' });
});
test('llm: Claude kaliti yo‘q bo‘lsa o‘tkazib yuboriladi', async () => {
  breaker.resetBreakers(); setKeys({ anthropic: '' });
  const calls = mockFetch((url) => (url.includes('googleapis') ? geminiOk('g') : fail));
  const r = await llm.llmComplete({ messages: msgs });
  assert.strictEqual(r.provider, 'gemini');
  assert.ok(!calls.some((c) => c.includes('anthropic')));
});
test('llm: hammasi yiqilsa null (chaqiruvchi deterministik fallback qiladi)', async () => {
  breaker.resetBreakers(); setKeys();
  mockFetch(() => fail);
  assert.strictEqual(await llm.llmComplete({ messages: msgs }), null);
});
test('llm: Claude 3 marta yiqilgach breaker ochiladi va qayta chaqirilmaydi', async () => {
  breaker.resetBreakers(); setKeys();
  let calls = mockFetch((url) => (url.includes('anthropic') ? fail : openaiOk('o')));
  for (let i = 0; i < 3; i++) await llm.llmComplete({ messages: msgs });
  calls = mockFetch((url) => (url.includes('anthropic') ? fail : openaiOk('o')));
  const r = await llm.llmComplete({ messages: msgs });
  assert.strictEqual(r.provider, 'openai');
  assert.ok(!calls.some((c) => c.includes('anthropic')), 'ochiq breaker Claude ni chaqirmasligi kerak');
});
test('llm: Gemini bir nechta kalit — birinchisi yiqilsa ikkinchisi ishlaydi', async () => {
  breaker.resetBreakers(); setKeys({ openai: '', anthropic: '', gemini: 'bad-key-1,good-key-2' });
  mockFetch((url, init) => (init.headers['x-goog-api-key'] === 'good-key-2' ? geminiOk('ok2') : fail));
  const r = await llm.llmComplete({ messages: msgs });
  assert.deepStrictEqual(r, { text: 'ok2', provider: 'gemini' });
});
test('llm: timeout bo‘lgan provayder keyingisiga o‘tadi', async () => {
  breaker.resetBreakers(); setKeys({ anthropic: '' });
  global.fetch = (url, init) => {
    if (String(url).includes('openai')) {
      return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted'))));
    }
    return Promise.resolve(new Response(JSON.stringify(geminiOk('tez').body), { status: 200 }));
  };
  const r = await llm.llmComplete({ messages: msgs, timeoutMs: 50 });
  assert.strictEqual(r.provider, 'gemini');
});
test('llm: JSON — ```json to‘sig‘i va atrof matnga chidamli', async () => {
  assert.deepStrictEqual(llm.parseJsonLoose('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepStrictEqual(llm.parseJsonLoose('Mana: {"q":["x"]} tamom'), { q: ['x'] });
  assert.strictEqual(llm.parseJsonLoose('json emas'), null);
  breaker.resetBreakers(); setKeys();
  mockFetch(() => claudeOk('{"queries":["kepka"],"must_exclude":[]}'));
  const r = await llm.llmCompleteJson({ messages: msgs });
  assert.deepStrictEqual(r.data.queries, ['kepka']);
});

// ---------- Telegram auth ----------
const TOKEN = '123456789:TEST_TOKEN_for_unit_tests_only';
function makeInitData(user, { token = TOKEN, authDate = Math.floor(Date.now() / 1000), tamper = false } = {}) {
  const params = new URLSearchParams();
  params.set('auth_date', String(authDate));
  params.set('query_id', 'AAH_test');
  params.set('user', JSON.stringify(user));
  const pairs = [];
  params.forEach((v, k) => pairs.push(`${k}=${v}`));
  pairs.sort();
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = crypto.createHmac('sha256', secret).update(pairs.join('\n')).digest('hex');
  if (tamper) params.set('user', JSON.stringify({ ...user, id: 999 }));
  params.set('hash', hash);
  return params.toString();
}
function setAuthEnv() {
  process.env.TELEGRAM_BOT_TOKEN = TOKEN;
  process.env.ADMIN_TELEGRAM_IDS = '111, 222';
}
test('auth: to‘g‘ri imzolangan initData qabul qilinadi', () => {
  setAuthEnv();
  const r = auth.verifyTelegramUserInitData(makeInitData({ id: 555, first_name: 'Ali', username: 'ali' }));
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.userId, '555');
});
test('auth: o‘zgartirilgan user (boshqa ID) rad etiladi', () => {
  setAuthEnv();
  assert.strictEqual(auth.verifyTelegramUserInitData(makeInitData({ id: 555 }, { tamper: true })).ok, false);
});
test('auth: boshqa bot tokeni bilan imzolangan initData rad etiladi', () => {
  setAuthEnv();
  assert.strictEqual(auth.verifyTelegramUserInitData(makeInitData({ id: 555 }, { token: '1:other' })).ok, false);
});
test('auth: 24 soatdan eski initData rad etiladi (replay)', () => {
  setAuthEnv();
  const old = Math.floor(Date.now() / 1000) - 25 * 3600;
  assert.strictEqual(auth.verifyTelegramUserInitData(makeInitData({ id: 555 }, { authDate: old })).ok, false);
});
test('auth: admin bo‘lmagan foydalanuvchi admin tekshiruvidan o‘tmaydi, admin o‘tadi', () => {
  setAuthEnv();
  assert.strictEqual(auth.verifyTelegramWebAppInitData(makeInitData({ id: 555 })).ok, false);
  const ok = auth.verifyTelegramWebAppInitData(makeInitData({ id: 222, first_name: 'Boss' }));
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.adminId, '222');
});
test('auth: bot imzolagan tgAuth token — to‘g‘ri/soxta/muddati o‘tgan/admin emas', () => {
  setAuthEnv();
  const sign = (id, exp) => `${id}.${exp}.${crypto.createHmac('sha256', TOKEN).update(`${id}.${exp}`).digest('hex')}`;
  const future = Date.now() + 3600_000;
  assert.strictEqual(auth.verifySignedAdminToken(sign('111', future)).ok, true);
  assert.strictEqual(auth.verifySignedAdminToken(`111.${future}.${'0'.repeat(64)}`).ok, false);
  assert.strictEqual(auth.verifySignedAdminToken(sign('111', Date.now() - 1000)).ok, false);
  assert.strictEqual(auth.verifySignedAdminToken(sign('555', future)).ok, false);
});
test('auth: TELEGRAM_BOT_TOKEN yo‘q bo‘lsa hamma narsa rad etiladi (kodda fallback token yo‘q)', () => {
  const data = makeInitData({ id: 222 });
  process.env.TELEGRAM_BOT_TOKEN = '';
  assert.strictEqual(auth.verifyTelegramWebAppInitData(data).ok, false);
  assert.strictEqual(auth.verifySignedAdminToken(`111.${Date.now() + 1000}.abcd`).ok, false);
});
test('auth: ADMIN_TELEGRAM_IDS bo‘sh bo‘lsa hech kim admin emas', () => {
  setAuthEnv();
  process.env.ADMIN_TELEGRAM_IDS = '';
  process.env.ADMIN_TELEGRAM_ID = '';
  assert.strictEqual(auth.verifyTelegramWebAppInitData(makeInitData({ id: 222 })).ok, false);
});
test('auth: admin xabaridagi tugma — adminga imzolangan Mini App, boshqa chatga bot havolasi', () => {
  setAuthEnv();
  const btn = auth.adminPanelButton('111', { requestId: 'REQ-1' });
  assert.ok(btn.web_app && !btn.url, 'adminga web_app tugmasi');
  const u = new URL(btn.web_app.url);
  assert.strictEqual(u.pathname, '/admin');
  assert.strictEqual(u.searchParams.get('req'), 'REQ-1');
  assert.strictEqual(auth.verifySignedAdminToken(u.searchParams.get('tgAuth')).ok, true);
  // Guruh yoki admin bo'lmagan chat: web_app tugmasi yuborilmaydi (Telegram rad etadi), token ham berilmaydi
  const other = auth.adminPanelButton('-100123');
  assert.ok(other.url && !other.web_app);
  assert.ok(other.url.endsWith('?start=admin') && !other.url.includes('tgAuth'));
});
test('auth: eskirgan initData + yaroqli token — kirish mumkin; ikkalasi yaroqsiz bo‘lsa rad', () => {
  setAuthEnv();
  const stale = makeInitData({ id: 222 }, { authDate: Math.floor(Date.now() / 1000) - 25 * 3600 });
  assert.strictEqual(auth.verifyAdminCredentials(stale, auth.signAdminToken('222')).ok, true);
  assert.strictEqual(auth.verifyAdminCredentials(stale, '').ok, false);
  assert.strictEqual(auth.verifyAdminCredentials('', '').ok, false);
  assert.strictEqual(auth.verifyAdminCredentials(makeInitData({ id: 555 }), auth.signAdminToken('555')).ok, false);
});

const spec = require(path.join(out, 'specialties.js'));
test('toifalar: har bir yo‘nalish guruhga tegishli, xaridor katalogidagi har bir toifani sotuvchi tanlay oladi', () => {
  const titles = new Set(spec.SPECIALTY_GROUPS.map((g) => g.title));
  for (const o of spec.SPECIALTY_OPTIONS) assert.ok(titles.has(o.group), `guruhsiz yo‘nalish: ${o.id} (${o.group})`);
  for (const g of spec.CATALOG_TREE) {
    for (const it of g.items) assert.ok(spec.getSpecialtyById(`cat:${it.key}`), `sotuvchida yo‘q toifa: ${it.key}`);
  }
  assert.ok(spec.CATALOG_TREE.some((g) => g.items.some((it) => it.key === 'smartphone')));
});
test('toifalar: elektronika talablari mos sotuvchiga boradi, o‘xshash so‘zlar adashtirmaydi', () => {
  const m = spec.specialtyMatches;
  assert.strictEqual(m('cat:smartphone', 'Apple iPhone 15 128GB'), true);
  assert.strictEqual(m('brand:apple', 'iPhone 15 128GB'), true);
  assert.strictEqual(m('combo:samsung:smartphone', 'iPhone 15 128GB'), false);
  assert.strictEqual(m('cat:laptop', 'MacBook Air M2'), true);
  assert.strictEqual(m('cat:console', 'PlayStation 5'), true);
  assert.strictEqual(m('cat:tablet', 'idish yuvish mashinasi uchun tabletka'), false);
  assert.strictEqual(m('cat:headphones', 'gaz kolonka Artel'), false);
  assert.strictEqual(m('cat:camera', 'muzlatkich kamera'), false);
  assert.strictEqual(m('cat:tv', 'iPhone 15'), false);
  // Avvalgi yo'nalishlar o'zgarmagan
  assert.strictEqual(m('cat:heater', 'Elektr isitgich 2000W'), true);
  assert.strictEqual(m('cat:gas_stove', 'Samsung televizor 55'), false);
  assert.strictEqual(spec.sanitizeSpecialties(spec.SPECIALTY_OPTIONS.map((o) => o.id)).length, spec.SPECIALTY_OPTIONS.length);
});

test('xaridorga taklif: qabul qilinmaguncha sotuvchi nomi, raqami va ID si berilmaydi', () => {
  const { offerForBuyer, hideSellerIdentity } = require(path.join(out, 'offer-privacy.js'));
  const offer = {
    id: 'OFF-1', requestId: 'REQ-1', sellerId: 'SEL-1', sellerName: 'Alisher Valiyev', sellerShopName: 'Smart Tex', sellerPhone: '+998901234567',
    sellerRegion: 'Xorazm', productName: 'Artel HD 455 (Smart Tex)', brand: 'Artel', model: 'HD 455', price: 5200000, condition: 'new',
    description: 'SMART TEX do‘koni, tel: 90 123-45-67 yoki +998 (90) 123 45 67, @smarttex_uz, t.me/smarttex. Narxi 5 200 000 so‘m, 12 oy kafolat',
    status: 'sent', createdAt: '2026-12-25T00:00:00Z',
  };
  const hidden = JSON.stringify(offerForBuyer(offer, {}));
  for (const leak of ['Smart Tex', 'SMART TEX', 'Alisher', 'SEL-1', '123-45-67', '123 45 67', '998', 'smarttex']) assert(!hidden.includes(leak), leak);
  assert(hidden.includes('5 200 000') && hidden.includes('12 oy kafolat') && hidden.includes('Artel HD 455'));
  // Boshqa taklif qabul qilingan: bu taklif yopiqligicha qoladi
  assert.strictEqual(offerForBuyer({ ...offer, status: 'sent' }, { acceptedOfferId: 'OFF-2' }).sellerShopName, '');
  assert.strictEqual(offerForBuyer({ ...offer, status: 'accepted' }, { acceptedOfferId: 'OFF-1' }).sellerPhone, '+998901234567');
  // Qabul qilinib bekor bo'lgan: nom qoladi, raqam yopiladi. Hech qachon qabul qilinmagan bo'lsa: nom ham yopiq
  const cancelled = offerForBuyer({ ...offer, status: 'cancelled', acceptedAt: '2026-12-25T01:00:00Z' }, {});
  assert.strictEqual(cancelled.sellerShopName, 'Smart Tex');
  assert.strictEqual(cancelled.sellerPhone, '');
  assert.strictEqual(offerForBuyer({ ...offer, status: 'cancelled' }, {}).sellerShopName, '');
  assert.strictEqual(hideSellerIdentity('Artelli model', { shopName: 'Artel' }), 'Artelli model');
});

const sq = require(path.join(out, 'search-quality.js'));
const catalog = require(path.join(out, 'catalog.js'));
test('qidiruv: byudjet so‘rovdan ajratiladi, o‘lcham va model raqamlari byudjet deb olinmaydi', () => {
  assert.deepStrictEqual(sq.extractBudget('televizor 5 mln gacha'), { maxSom: 5000000, query: 'televizor' });
  assert.deepStrictEqual(sq.extractBudget("samsung muzlatgich 3,5 million so'mgacha"), { maxSom: 3500000, query: 'samsung muzlatgich' });
  assert.deepStrictEqual(sq.extractBudget('телевизор до 5 млн сум'), { maxSom: 5000000, query: 'телевизор' });
  assert.deepStrictEqual(sq.extractBudget('kir yuvish mashinasi 4000000 gacha'), { maxSom: 4000000, query: 'kir yuvish mashinasi' });
  assert.strictEqual(sq.extractBudget('iphone 15 128gb').maxSom, null);
  assert.strictEqual(sq.extractBudget('televizor 55 dyuym').maxSom, null);
  assert.strictEqual(sq.extractBudget('5 mln').maxSom, null);
});
test('katalog: so‘rov so‘zlari (kirill/lotin, ko‘plik, o‘lchov so‘zlari) bazadagi matnga moslanadi', () => {
  assert.deepStrictEqual(catalog.catalogTokens('Samsung televizorlar 55 dyuym'), ['samsung', 'televizor', '55']);
  assert.deepStrictEqual(catalog.catalogTokens('arzon konditsioner 12'), ['konditsioner', '12']);
  assert.deepStrictEqual(catalog.catalogTokens('холодильник артель'), ['xolodilnik', 'artel']);
  assert.deepStrictEqual(catalog.catalogTokens('uchun eng arzon'), []);
  assert.strictEqual(catalog.normKey('UE 55-DU7100 UXCE'), 'ue55du7100uxce');
});
test('katalog: so‘rov toifasi aniqlanadi (aniqroq toifa ustun), har toifaning qidiruv so‘zi bor', () => {
  assert.strictEqual(spec.detectMarketCategory('samsung televizor 55').key, 'tv');
  assert.strictEqual(spec.detectMarketCategory('robot changyutkich xiaomi').key, 'robot_vacuum');
  assert.strictEqual(spec.detectMarketCategory('холодильник артель').key, 'fridge');
  assert.strictEqual(spec.detectMarketCategory('divan'), null);
  for (const c of spec.MARKET_CATEGORIES) assert.ok(c.query && c.keywords.length > 0, c.key);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      passed++;
      console.log(`  ✓ ${name}`);
    } catch (err) {
      failed++;
      console.log(`  ✗ ${name}\n      ${err && err.message}`);
    }
  }
  console.log(`\n${passed} o'tdi, ${failed} yiqildi`);
  process.exit(failed ? 1 : 0);
})();
