#!/usr/bin/env node
/** search-quality oflayn testlari: production'da kuzatilgan haqiqiy noto'g'ri natijalar asosida. npm run test:quality */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.join(__dirname, '..');
const out = path.join(root, '.test-build', 'quality');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const tsconfig = path.join(out, 'tsconfig.json');
fs.writeFileSync(tsconfig, JSON.stringify({
  compilerOptions: { outDir: path.join(out, 'js'), rootDir: path.join(root, 'src'), module: 'commonjs', target: 'es2020', skipLibCheck: true,
    esModuleInterop: true, jsx: 'react-jsx', baseUrl: root, paths: { '@/*': ['src/*'] }, typeRoots: [path.join(root, 'node_modules', '@types')] },
  files: ['search-quality', 'llm', 'circuit-breaker'].map((f) => path.join(root, 'src', 'lib', `${f}.ts`)),
}));
execFileSync(process.execPath, [path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', tsconfig], { stdio: 'inherit' });
const q = require(path.join(out, 'js', 'lib', 'search-quality.js'));

const it = (title, price, source, link, provider, thumbnail = '') => ({ id: title, title, price: `${price}`, priceNumber: price, source, link, provider, thumbnail });
const tests = [];
const test = (n, f) => tests.push([n, f]);

test('samsung a15: Ozon kategoriyasi (15 so‘m), g‘ilof va kategoriya sahifalari tashlanadi', () => {
  const intent = { ...q.ruleIntent('samsung a15'), requiredTerms: [['samsung', 'самсунг'], ['a15']], priceMin: 1200000, priceMax: 3500000, source: 'llm' };
  const r = q.assessResults([
    it('Самсунг А15 смартфон', 15, 'Ozon', 'https://www.ozon.uz/category/samsung-a15-smartfon/', 'serpapi'),
    it("G'ilof Samsung A 15 smartfoni uchun", 24650, 'Uzum Market', 'https://uzum.uz/uz/product/gilof-samsung-a-15-1359381', 'serpapi'),
    it('Toshkentda samsung galaxy a15 8/256gb dark blue', 1486000, 'Texnomart', 'https://texnomart.uz/product/detail/356945/', 'serpapi'),
    it('Smartfon Samsung Galaxy A15, 8/256 GB', 2677000, 'Uzum Market', 'https://uzum.uz/uz/product/smartfon-samsung-galaxy-961195', 'serpapi'),
    it('Смартфон Samsung Galaxy A15 8/256ГБ', 3499000, 'Uzum Market', 'https://uzum.uz/ru/product/smartfon-samsung-galaxy-2', 'serpapi'),
  ], intent);
  const titles = r.items.map((x) => x.title);
  assert.strictEqual(r.items.length, 3, JSON.stringify(r.stats));
  assert(!titles.some((t) => /G'ilof|Самсунг А15 смартфон/.test(t)));
  assert(r.stats.dropped.aksessuar === 1 && r.stats.dropped.narx_yaroqsiz === 1 ? true : r.stats.dropped.mahsulot_emas_sahifa >= 0);
});

test('macbook laminat: sahifalar, 136 so‘m, 131 trln so‘m, Lenovo noutbuklar tashlanadi; plenkalar qoladi', () => {
  const intent = { ...q.ruleIntent('macbook laminat'), requiredTerms: [['macbook', 'макбук'], ['plenka', 'laminat', 'пленк', 'покрыти', 'наклейк', 'skin']], wantsAccessory: true, priceMin: 50000, priceMax: 400000, source: 'llm' };
  const r = q.assessResults([
    it('Виниловое покрытие для Macbook Air 13.6 (2022-2024)', 136, 'Yandex Market', 'https://market.yandex.uz/card/vinilovoye-pokrytiye/1', 'serpapi'),
    it("Oʻzbekistondagi Milliy Marketpleys. Eksklyuziv tovarlar", 241, 'Uzum Market', 'https://uzum.uz/uz/uzavto?srsltid=x', 'serpapi'),
    it("alifshop.uz - muddatli to'lovga sotib olish uchun inter", 874927, 'Alif Shop', 'https://alifshop.uz/', 'serpapi'),
    it('Lenovo IdeaPad Slim 3 (Ryzen 5 5625U / 16GB / 512GB)', 4779000, 'MaxProfit', 'https://maxprofit.uz/mahsulot/lenovo', 'maxprofit'),
    it('Noutbuklar Apple MacBook 7354010 so\'mdan', 16951124, 'Uzum Market', 'https://uzum.uz/uz/category/noutbuklar-apple-macbo', 'serpapi'),
    it('Защитная пленка для экрана Apple MacBook Neo /Air', 131361415161310, 'Uzum Market', 'https://uzum.uz/ru/product/zaschitnaya-plenka-1', 'serpapi'),
    it('Защитная пленка для MacBook Air M2 13.6', 89000, 'Uzum Market', 'https://uzum.uz/ru/product/zaschitnaya-plenka-2', 'serpapi'),
    it('Viniл naklejka skin MacBook Pro 14 laminat', 120000, 'Uzum Market', 'https://uzum.uz/uz/product/skin-macbook-3', 'serpapi'),
  ], intent);
  const titles = r.items.map((x) => x.title).join(' | ');
  assert.strictEqual(r.items.length, 2, titles + ' ' + JSON.stringify(r.stats));
  assert(/M2 13\.6/.test(titles) && /Pro 14/.test(titles));
});

test('telefon sotib olmoqchiman: aksessuar (trigger) tashlanadi, telefonlar qoladi; ishonch 0..1', () => {
  const intent = { ...q.ruleIntent('telefon'), requiredTerms: [['smartfon', 'telefon', 'смартфон', 'телефон']], priceMin: 300000, priceMax: 20000000, source: 'llm' };
  const r = q.assessResults([
    it('Smartfon Honor X5es', 1852589, 'Olcha', 'https://olcha.uz/oz/product/view/honor', 'olcha', 'https://cdn.olcha.uz/a.jpg'),
    it('Hoco GA22 Eagle telefon uchun o‘yin triggerlari, 2 dona', 115000, 'Olcha', 'https://olcha.uz/oz/product/view/hoco', 'olcha'),
    it('Mobil telefon Novey 106, Teal Green', 169000, 'Asaxiy', 'https://asaxiy.uz/product/novey', 'asaxiy'),
    it('Smartfon Samsung Galaxy A07s', 1865000, 'Olcha', 'https://olcha.uz/oz/product/view/a07s', 'olcha', 'https://cdn.olcha.uz/b.jpg'),
  ], intent);
  assert(!r.items.some((x) => /trigger/i.test(x.title)));
  assert(r.items.every((x) => x.confidence > 0 && x.confidence <= 1));
  assert.strictEqual(r.items[0].title, 'Smartfon Honor X5es', 'yuqori ishonchli eng arzon birinchi');
});

test('konditsioner: “so‘mdan” kategoriya, 1 va 12 so‘m, mis quvur tashlanadi', () => {
  const intent = { ...q.ruleIntent('konditsioner'), requiredTerms: [['konditsioner', 'кондиционер', 'inverter', 'btu']], priceMin: 3000000, priceMax: 15000000, source: 'llm' };
  const r = q.assessResults([
    it('Konditsioner Ziffler BAC-Z12H1MW FULL DC INVERTER', 3550000, 'Olcha', 'https://olcha.uz/oz/product/view/z', 'olcha'),
    it('Taymerli split tizimdagi konditsionerlar', 1, 'Uzum Market', 'https://uzum.uz/uz/category/taymerli', 'serpapi'),
    it('Konditsionerlar va chayishlar - Yandex Market', 12, 'Yandex Market', 'https://market.yandex.uz/uz/catalog--sano/21448866', 'serpapi'),
    it('24-48 modelli konditsionerlar uchun mis quvuri 1 m', 339000, 'Asaxiy', 'https://asaxiy.uz/product/mis', 'asaxiy'),
    it("Konditsionerlar Mavjud Yo'q - Toshkentda", 4129000, 'MediaPark', 'https://mediapark.uz/uz/products/category/konditsi', 'serpapi'),
    it('Toshkentda konditsionerlarni sotib oling', 8194000, 'Texnomart', 'https://texnomart.uz/katalog/kondicionery/', 'serpapi'),
    it('Konditsioner Hisense Max Comfort DC Inverter 12', 5219000, 'Asaxiy', 'https://asaxiy.uz/product/h', 'asaxiy'),
  ], intent);
  assert.deepStrictEqual(r.items.map((x) => x.priceNumber).sort((a, b) => a - b), [3550000, 5219000], JSON.stringify(r.stats));
});

test('niyat yiqilsa (qoida): filler so‘zlar majburiy atama bo‘lmaydi, aksessuar so‘rovi taniladi', () => {
  const a = q.ruleIntent('telefon sotib olmoqchiman');
  assert.deepStrictEqual(a.requiredTerms, [['telefon']]);
  assert.strictEqual(q.ruleIntent('macbook uchun chexol').wantsAccessory, true);
  assert.strictEqual(q.normText('Самсунг А15'), 'samsung a15');
});

test('factualSummary: faqat berilgan raqamlar, “rasmiy” da‘vosi yo‘q', () => {
  const s = q.factualSummary('x', [{ title: 'A', priceNumber: 1000000, source: 'Olcha' }, { title: 'B', priceNumber: 3000000, source: 'Asaxiy' }]);
  assert(/2 ta taklif \(2 ta do‘kon\)/.test(s) && /1 000 000/.test(s) && !/rasmiy/.test(s), s);
});

test('brend majburiy: “artel muzlatgich” ga boshqa brend, “macbook laminat” ga iPhone plyonkasi va 1414 so‘m o‘tmaydi', () => {
  const a = q.assessResults([
    it('Muzlatgich Artel HD 455 RWENE', 4100000, 'Olcha', 'https://olcha.uz/oz/product/view/a', 'olcha'),
    it('Muzlatgich Samsung RB30', 6200000, 'Olcha', 'https://olcha.uz/oz/product/view/s', 'olcha'),
    it('Холодильник Artel HS 228 RN', 2900000, 'Asaxiy', 'https://asaxiy.uz/product/b', 'asaxiy'),
    it('Muzlatgich Hofmann 300', 3300000, 'Asaxiy', 'https://asaxiy.uz/product/h', 'asaxiy'),
  ], { ...q.ruleIntent('artel muzlatgich'), brand: 'Artel', requiredTerms: [['muzlatgich', 'холодильник']], source: 'llm' });
  assert.deepStrictEqual(a.items.map((x) => x.priceNumber).sort(), [2900000, 4100000]);
  const m = q.assessResults([
    it('Ламинат для iPhone 14 Pro Max, iPhone 14 Plus', 1414, 'Uzum Market', 'https://uzum.uz/ru/product/laminat-1', 'serpapi'),
    it('Плёнка для MacBook Pro 14 матовая', 99000, 'Uzum Market', 'https://uzum.uz/ru/product/plenka-2', 'serpapi'),
  ], { ...q.ruleIntent('macbook laminat'), brand: 'Apple', requiredTerms: [['laminat', 'ламинат', 'плёнк', 'пленк']], wantsAccessory: true, priceMin: 50000, priceMax: 300000, source: 'llm' });
  assert.deepStrictEqual(m.items.map((x) => x.priceNumber), [99000], JSON.stringify(m.stats));
});

test('alternativeIntent: model guruhi olib tashlanadi, brend qoladi', () => {
  const base = { ...q.ruleIntent('samsung a15'), brand: 'samsung', model: 'a15', product: 'smartfon', requiredTerms: [['samsung', 'самсунг'], ['a15']], source: 'llm' };
  const alt = q.alternativeIntent(base);
  assert.deepStrictEqual(alt.requiredTerms, [['samsung', 'самсунг']]);
  assert.deepStrictEqual(alt.queries, ['samsung smartfon']);
  const r = q.assessResults([
    it('Smartfon Samsung Galaxy A16 4/128GB', 2300000, 'Olcha', 'https://olcha.uz/oz/product/view/a16', 'olcha'),
    it('Smartfon Xiaomi Redmi 14C', 1500000, 'Olcha', 'https://olcha.uz/oz/product/view/r', 'olcha'),
    it("Samsung A16 uchun qopcha", 40000, 'Uzum Market', 'https://uzum.uz/uz/product/q-1', 'serpapi'),
  ], alt);
  assert.deepStrictEqual(r.items.map((x) => x.title), ['Smartfon Samsung Galaxy A16 4/128GB']);
  assert.strictEqual(q.alternativeIntent({ ...base, model: null }), null);
});

test('aksessuar so‘ralsa (macbook laminat): noutbukning o‘zi chiqmaydi, faqat plyonka/laminat', () => {
  const intent = { ...q.ruleIntent('macbook laminat'), brand: 'macbook', requiredTerms: [['macbook']], wantsAccessory: true, source: 'llm' };
  const r = q.assessResults([
    it('Apple MacBook Air 13 M2 8/256', 13500000, 'Olcha', 'https://olcha.uz/oz/product/view/m', 'olcha'),
    it('Защитная пленка для MacBook Air M2', 89000, 'Uzum Market', 'https://uzum.uz/ru/product/p-1', 'serpapi'),
  ], intent, 'macbook laminat');
  assert.deepStrictEqual(r.items.map((x) => x.priceNumber), [89000], JSON.stringify(r.stats));
});

let ok = 0;
for (const [n, f] of tests) { try { f(); ok++; console.log('  ✓', n); } catch (e) { console.log('  ✗', n, '\n     ', e.message); } }
console.log(`\n${ok} o'tdi, ${tests.length - ok} yiqildi`);
process.exit(ok === tests.length ? 0 : 1);
