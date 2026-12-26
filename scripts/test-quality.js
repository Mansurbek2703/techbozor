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
    esModuleInterop: true, resolveJsonModule: true, jsx: 'react-jsx', baseUrl: root, paths: { '@/*': ['src/*'] }, typeRoots: [path.join(root, 'node_modules', '@types')] },
  files: ['search-quality', 'llm', 'circuit-breaker', 'appliances', 'smart-filters', 'title-facts', 'specialties', 'store-pages', 'product-specs', 'serpapi', 'model-code', 'offer-link', 'page-text', 'anthropic', 'adviser'].map((f) => path.join(root, 'src', 'lib', `${f}.ts`)),
}));
execFileSync(process.execPath, [path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', tsconfig], { stdio: 'inherit' });
// Kompilyatsiya qilingan kodda '@/…' yo'llari shu papkaga qaratiladi
const Module = require('module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (id, ...rest) { return resolve.call(this, id.startsWith('@/') ? path.join(out, 'js', id.slice(2)) : id, ...rest); };
const lib = (f) => require(path.join(out, 'js', 'lib', `${f}.js`));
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

test('brendlar: boshqacha yozilgan va yangi brendlar taniladi, katalogda har bir maishiy texnikaning brendlari bor', () => {
  const { filterBrand, detectBrand, OTHER_BRAND } = require(path.join(out, 'js', 'components', 'product', 'brand.js'));
  for (const [title, brand] of [['Швейная машина Чайка 134', 'Chayka'], ['Бытовой однокамерный холодильник "Мidea" MDRD168', 'Midea'], ['Стиральная машина "Веkо WSRE 7512"', 'Beko'],
    ['Toster Russell Hobbs 22601', 'Russell Hobbs'], ['Go`sht maydalagich Aksion M12.11', 'Aksion'], ['Холодильник двухкамерный AVL-RF 65 WR', 'Avalon'], ['Пылесос ART VCC 0120', 'Artel'],
    ['Робот-пылесос Trouver E10', 'Trouver'], ['Телевизор KÖNNEN 32KN100HS', 'Konnen'], ['Кондиционер PRMFR-12SNR1-INV/2S', 'Premier'], ['Тепловентилятор Fan Heater', OTHER_BRAND]]) assert.strictEqual(filterBrand(title), brand, title);
  // Saqlangan parametrlar kaliti shu ro'yxatga bog'liq: yangi brendlar bu yerga tushmasligi kerak
  assert.strictEqual(detectBrand('Газовый котел Navien Deluxe S 13K'), OTHER_BRAND);
  const { CATALOG_TREE } = lib('specialties');
  for (const g of CATALOG_TREE) for (const i of g.items) {
    if (g.id === 'electronics') continue;
    assert(i.brands.length >= 5, `${i.key}: ${i.brands.length} ta brend`);
    assert.strictEqual(new Set(i.brands).size, i.brands.length, i.key);
    for (const b of i.brands) assert.strictEqual(filterBrand(`${b} ${i.query}`), b, `${i.key}: ${b}`);
  }
  const intent = q.ruleIntent('Chayka tikuv mashinasi');
  const r = q.assessResults([it('Швейная машина Чайка 134', 1500000, 'Olcha', 'https://olcha.uz/ru/product/view/chayka-134'), it('Tikuv mashinasi Janome 1522', 2100000, 'Olcha', 'https://olcha.uz/ru/product/view/janome-1522')], intent, 'Chayka tikuv mashinasi');
  assert.deepStrictEqual(r.items.map((x) => x.title), ['Швейная машина Чайка 134']);
});

test('tur nomi bo‘laklab majburiy qilinsa ham ruscha sarlavhali takliflar tushib qolmaydi', () => {
  const intent = { ...q.ruleIntent('suv isitgich 80 litr'), requiredTerms: [['suv'], ['isitgich'], ['80 litr', '80 l', 'sakson litr']], source: 'llm' };
  const r = q.assessResults([it('Водонагреватель Royal R WH 2.0 80L, белый', 1900000, 'Alif Shop', 'https://alifshop.uz/moderated-offer/royal-80'), it('Suv isitgich ECOPOWER 80 litr', 1700000, 'Olcha', 'https://olcha.uz/oz/product/view/ecopower-80'),
    it('Водонагреватель Royal R WH 1.5 50L, белый', 1500000, 'Alif Shop', 'https://alifshop.uz/moderated-offer/royal-50')], intent, 'suv isitgich 80 litr');
  assert.deepStrictEqual(r.items.map((x) => x.priceNumber).sort(), [1700000, 1900000]);
  // Xaridor so'ragan xususiyat (simsiz) majburiy bo'lib qoladi
  const s = q.assessResults([it('Пылесос Bosch BGL35, 2200 Вт', 1900000, 'Olcha', 'https://olcha.uz/ru/product/view/bosch-bgl35'), it('Simsiz changyutgich Dyson V8', 5900000, 'Olcha', 'https://olcha.uz/ru/product/view/dyson-v8')],
    { ...q.ruleIntent('simsiz changyutgich'), requiredTerms: [['simsiz', 'беспроводной']], source: 'llm' }, 'simsiz changyutgich');
  assert.strictEqual(s.items[0].priceNumber, 5900000);
});

test('dazmol taxtasi chexoli, choynak-zavarnik, kompyuter ventilyatori va suv sovutgichi o‘z o‘rnida', () => {
  const { classifyTitle } = lib('appliances');
  const is = (t, type) => { const c = classifyTitle(t); assert.strictEqual(c.kind === 'product' ? c.type.key : null, type, t); };
  for (const t of ['Dazmol doskasining chexoli Nika ЧП1', 'Чайник для заварки 0.6 л Vicalina VL-167', 'Kukmara Steklyanniy chaynik French Press 1l (136)', 'VL-089 VICALINA PORSHIN CHAYNIK 800ML', 'Чайник без крышки Vecchio Vienna', 'Чайник Vicalina VL-9258 3 л Нержавеющая сталь',
    'Чайник Ardesto AR3012GB (1.2 л), прозрачный', '2E Gaming Air Cool Infinity ACF120IW-ARGB G‘ilofli ventilyator, 120 mm', 'Go`sht maydalagich qismlari Gorenje MMC-GA4']) is(t, null);
  for (const t of ['Электрочайник Vicalina VL-1130', 'Чайник Philips HD9318/00 Viva Collection', 'Chaynik Bosch TWK8611P', 'Чайник Braun Multiquick 3 WK300 cream', 'Термопот Shivaki SH-TE-5.0P']) is(t, 'kettle');
  is('Suv sovutgichi LORETTO LD-105S freon bilan sovitish', 'water_dispenser'); is('Muzlatgich LG GC-B257', 'fridge'); is('Ventilyator 2E PowerWind 30A, black', 'fan'); is('HEPA filtrli changyutgich Bosch', 'vacuum');
});

test('parametrlar: havola va jadval sarlavhasi parametr emas, sutkalik sarf quvvat emas, nomdagi kg ustun', () => {
  const { cleanRows } = lib('product-specs');
  const rows = (list, title, type) => cleanRows(list.map(([label, value]) => ({ label, value })), title, type).map((r) => `${r.label}=${r.value}`);
  assert.deepStrictEqual(rows([['https', '//youtu.be/2QItdhE8U3w'], ['Характеристика', 'Параметр'], ['Примерные габариты', '600×645×1800 мм']]).map((x) => x.split('=')[0]), ['O‘lchamlari']);
  assert(rows([['Потребляемая мощность', '4.17 кВт·ч / 24 часа']])[0].startsWith('Energiya sarfi='));
  assert.deepStrictEqual(rows([['Потребляемая мощность, кВт/ч', '2'], ['Напряжение сети, В', '230']], 'Духовой шкаф Hansa BOEW64111', 'oven'), ['Quvvat=2 kVt', 'Kuchlanish=230 V']);
  assert.deepStrictEqual(rows([['Потребляемая мощность, кВт/ч', '0.9']], 'Холодильник Hansa FK3356', 'fridge'), ['Energiya sarfi=0.9 kVt·soat']);
  const t = 'Стиральная машина Toshiba 9кг TW-BL100A4UZ(WK)';
  assert.deepStrictEqual(rows([['Yuklash hajmi', '7 kg']], t, 'washing'), []); assert.deepStrictEqual(rows([['Yuklash hajmi', '9 kg']], t, 'washing'), ['Yuklash hajmi=9 kg']);
});

test('do‘kon toifa sahifalari: Texnomart va Idea kartochkalaridan nomi, narxi va manzili o‘qiladi', () => {
  const { readTexnomart, readIdea, storePagesOf } = lib('store-pages');
  const item = (n, name, price, stock) => `{"@type":"ListItem","position":${n},"item":{"@type":"Product","name":"${name}","category":"Духовки","sku":${n},"url":"https://texnomart.uz/ru/product/detail/${n}","offers":{"@type":"Offer","availability":"https://schema.org/${stock}","priceCurrency":"UZS","price":${price}},"image":"https://mini-io-api.texnomart.uz/${n}.webp"}}`;
  assert.deepStrictEqual(readTexnomart(`<script>{"itemListElement":[${item(94692, 'Духовой шкаф Hansa \\"BOES\\"', 5465000, 'InStock')},${item(2, 'Yo‘q', 100, 'OutOfStock')}]}</script>`),
    [{ title: 'Духовой шкаф Hansa "BOES"', price: 5465000, url: 'https://texnomart.uz/ru/product/detail/94692/', image: 'https://mini-io-api.texnomart.uz/94692.webp' }]);
  // Oylik to'lov (391 500) narx deb olinmaydi
  assert.deepStrictEqual(readIdea('<div class="group/product relative"><img src="/_next/image?url=https%3A%2F%2Fapi.idea.uz%2Fa.png&amp;w=32"/><a class="font-semibold line-clamp-2 grow" href="/product/10740-loretto-lbo">Духовой шкаф Loretto LBO</a><div class="flex-center font-bold text-white">391 500 сум<!-- --> х <!-- -->6 мес</div><div class="font-bold leading-none text-xs">2 349 000 сум</div></div>'),
    [{ title: 'Духовой шкаф Loretto LBO', price: 2349000, url: 'https://idea.uz/product/10740-loretto-lbo', image: 'https://api.idea.uz/a.png' }]);
  assert(storePagesOf('oven').includes('texnomart:duhovki'));
});

test('suv isitish qozoni: xato yozilganda ham kotyol chiqadi, suv isitgich o‘z turida qoladi', () => {
  for (const [text, type] of [['suv istish qozoni', 'boiler'], ['suv isitish qozoni', 'boiler'], ['isitish qozoni', 'boiler'], ['suv isitgich', 'water_heater'], ['suv isitish', 'water_heater'], ['boyler', 'water_heater']])
    assert.strictEqual(q.ruleIntent(text).applianceKey, type, text);
  const { classifyTitle } = lib('appliances');
  assert.strictEqual(classifyTitle('Настенный котëл Warmhaus Lawa 32 kwt одноконтурный с приоритетом бойлера.').type.key, 'boiler');
  assert(lib('title-facts').factsFromTitle('ГАЗОВЫЙ КОТЕЛ ДВУХКОНТУРНЫЙ 30kw CASELA').some((r) => r.label === 'Quvvat' && r.value === '30 kVt'));
});

test('model bo‘yicha qidiruv: turi do‘kon sarlavhalaridan olinadi, boshqa modelning arzon narxi chiqmaydi', () => {
  for (const [text, code] of [['Artel SE25', 'se25'], ['artel se 25', 'se25'], ['Artel HS 228', 'hs228'], ['LG P12SP', 'p12sp'], ['Artel kir yuvish mashinasi SE25', 'se25'], ['samsung a15', 'a15'], ['Artel ART-0660', 'art0660'],
    ['konditsioner 12', null], ['konditsioner r32', null], ['samsung televizor 55 dyuym', null], ['Artel tv 43', null], ['samsung 256gb', null], ['muzlatgich 300 litr', null], ['lg 55', null], ['Artel kir yuvish mashinasi', null], ['konditsioner 12lik inverter', null]])
    assert.strictEqual(q.queryModelCode(text), code, text);
  for (const [title, code, has] of [['Стиральная машина Artel SE-25 2,5кг', 'se25', true], ['Artel SE250', 'se25', false], ['Кондиционер LG P12SP2', 'p12sp', false], ['Кондиционер LG P12SP (Dual Cool)', 'p12sp', true], ['Artel HS228RND', 'hs228', true], ['Вытяжка Artel 0660 Rainbow', 'art0660', true], ['Samsung WW80J6210', 'ww80', true], ['Artel ART-0960', 'art0660', false]])
    assert.strictEqual(q.titleHasModel(title, code), has, title);
  const items = [it('Стиральная машина Artel SE25 Mini', 699000, 'Alif Shop', 'https://alifshop.uz/moderated-offer/a-1'), it('Artel SE25 Mini 2,5 kg yarimavtomat kir yuvish mashinasi', 639000, 'Asaxiy', 'https://asaxiy.uz/product/artel-se25-mini'),
    it('Холодильник Artel HS 117 RN', 1891000, 'MaxProfit', 'https://maxprofit.uz/mahsulot/hs117'), it('Стиральная машина Artel TC60', 500000, 'Glotr', 'https://glotr.uz/artel-tc60-p-1/')];
  const guessed = { ...q.ruleIntent('Artel SE25'), brand: 'Artel', model: 'SE25', applianceKey: 'fridge', product: 'muzlatgich', requiredTerms: [['artel'], ['se25']], priceMin: 2000000, priceMax: 9000000, source: 'llm' };
  const real = q.intentFromTitles(guessed, 'Artel SE25', items);
  assert.strictEqual(real.applianceKey, 'washing');
  const shown = q.onlyRequestedModel(q.assessResults(items, real, 'Artel SE25').items, 'Artel SE25');
  assert.deepStrictEqual(shown.items.map((x) => x.priceNumber).sort(), [639000, 699000]); assert.strictEqual(shown.exact, true);
  // Foydalanuvchi turini o'zi yozsa yoki model hech qayerda bo'lmasa — tur o'zgarmaydi, o'xshashlari ochiq belgilanadi
  assert.strictEqual(q.intentFromTitles(guessed, 'Artel muzlatgich SE25', items), guessed);
  assert.strictEqual(q.intentFromTitles(guessed, 'Artel ZX999', items), guessed);
  assert.strictEqual(q.onlyRequestedModel(items, 'Artel ZX999').exact, false); assert.strictEqual(q.onlyRequestedModel(items, 'Artel').exact, null);
});

test('AI o‘lchamni yoki ortiqcha so‘zni majburiy qilsa ham texnika qidiruvi bo‘sh qaytmaydi', () => {
  const items = [it('Холодильник Artel HD 395 FWEN, 305 л', 4500000, 'Glotr', 'https://glotr.uz/artel-hd395-p-1/'), it('Холодильник Samsung RB30, 311 литров', 6500000, 'Glotr', 'https://glotr.uz/samsung-rb30-p-2/'), it('Холодильник Premier PRM-96, 87 л', 1700000, 'Glotr', 'https://glotr.uz/premier-prm96-p-3/')];
  for (const terms of [[['muzlatgich', 'холодильник'], ['300 litr', '300 l', '300']], [['muzlatgich'], ['sig‘imli', 'вместительный']]]) {
    const r = q.assessResults(items, { ...q.ruleIntent('muzlatgich 300 litr'), requiredTerms: terms, source: 'llm' }, 'muzlatgich 300 litr');
    assert.deepStrictEqual(r.items.map((x) => x.priceNumber).sort(), [4500000, 6500000], JSON.stringify(r.stats));
  }
  for (const text of ['havo tozalagich h13', 'usb c 65w']) assert.strictEqual(q.queryModelCode(text), null, text);
});

test('kir yuvish kukuni mashina emas: arzonligi uchun "kir yuvish mashinasi" boshida chiqmaydi', () => {
  const r = q.assessResults([it('Стиральный порошок Persil Professional', 503978, 'Alif Shop', 'https://alifshop.uz/moderated-offer/persil-1'), it('Детский стиральный порошок Ушастый Нянь, 4,5 кг', 542055, 'Alif Shop', 'https://alifshop.uz/moderated-offer/nyan-1'), it('Стиральная машина Artel SE25 Mini', 589000, 'Alif Shop', 'https://alifshop.uz/moderated-offer/se25-1')], q.ruleIntent('kir yuvish mashinasi'), 'kir yuvish mashinasi');
  assert.deepStrictEqual(r.items.map((x) => x.priceNumber), [589000]);
});

test('oq konditsioner ham konditsioner, kir konditsioneri esa emas', () => {
  const { classifyTitle } = lib('appliances');
  for (const t of ['Кондиционер Artel Marvarid 12 Inverter, белый', 'Konditsioner Hofmann 12 white', 'Кондиционер Shivaki Elegant 12 INV, белая', 'Konditsioner Artel 12 beliy', 'Konditsioner Midea belyy', 'Кондиционер TCL бежево-белый']) { const c = classifyTitle(t); assert(c.kind === 'product' && c.type && c.type.key === 'ac', t); }
  for (const t of ['Кондиционер для белья Lenor 1 л', 'Кондиционер для детского белья', 'Kir uchun konditsioner Vernel', 'Кондиционер-ополаскиватель для белья', 'Бальзам-кондиционер для волос']) assert(!(classifyTitle(t).kind === 'product' && classifyTitle(t).type?.key === 'ac'), t);
});

test('AI taxmin qilgan narx haqiqiy arzon texnikani yashirmaydi; pristavka, kronshteyn va nasadka texnika emas', () => {
  const items = [589000, 649440, 2100000, 2900000, 3900000].map((p, i) => it(`Стиральная машина Artel SE2${i} Mini`, p, 'Alif Shop', `https://alifshop.uz/moderated-offer/se2${i}-artel-mini`));
  const r = q.assessResults(items, { ...q.ruleIntent('kir yuvish mashinasi Artel'), priceMin: 2500000, priceMax: 9000000, source: 'llm' }, 'kir yuvish mashinasi Artel');
  assert.strictEqual(Math.min(...r.items.map((x) => x.priceNumber)), 589000);
  const { classifyTitle } = lib('appliances');
  const is = (t, k) => { const c = classifyTitle(t); return c.kind === 'product' && c.type?.key === k; };
  for (const t of ['Z1 Mix Android smart TV qutisi', 'Televizorni eguvchi va burilish moslamasi 43-90″ 2E Godkokma']) assert(!is(t, 'tv'), t);
  assert(!is('Пылесос с контейнером для пыли Karcher 2.863-234.0 , черный', 'vacuum'));
  assert(is('Пылесос Karcher WD 3 S 1.628-135.0', 'vacuum') && is('Televizor Artel UA32H4101 steel', 'tv'));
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

const ap = lib('appliances');
const sf = lib('smart-filters');

test('imlo xatolari: texnika nomi topiladi, to‘g‘ri so‘z va boshqa tovar nomlari o‘zgarmaydi', () => {
  for (const [raw, type] of [['muzlagich', 'fridge'], ['muzlagch', 'fridge'], ['muz latgich', 'fridge'], ['kanditsaner', 'ac'], ['televzor', 'tv'], ['kir yuvsh mashinasi', 'washing'], ['changyutgch', 'vacuum'], ['халадильник', 'fridge']]) {
    const c = ap.correctQuery(raw);
    assert.strictEqual(ap.parseQueryType(c.query).type?.key, type, `${raw} → ${c.query}`);
  }
  for (const raw of ['muzlatgich', 'krossovka', 'divan', 'konditer', 'bolalar kiyimi', 'velosiped', 'parda']) assert.strictEqual(ap.correctQuery(raw).corrected, false, raw);
});

test('muzlagich: tozalash suyuqligi va qo‘lqop eng arzon bo‘lib chiqmaydi', () => {
  const r = q.assessResults([
    it('Очиститель для холодильников и морозильных камер "Diversey" SUMA FREEZE D2.9, 5,2KG', 612000, 'Glotr', 'https://glotr.uz/p/1', 'serpapi'),
    it('Перчатки одноразовые нитриловые, размеры L/M', 45000, 'Glotr', 'https://glotr.uz/p/2', 'serpapi'),
    it('Muzlatgich polkasi', 90000, 'Uzum Market', 'https://uzum.uz/uz/product/p-3', 'serpapi'),
    it('Холодильник Artel HD 455 RWENE, 345 л', 5200000, 'Olcha', 'https://olcha.uz/oz/product/view/a', 'olcha'),
  ], q.ruleIntent('muzlagich'), 'muzlagich');
  assert.deepStrictEqual(r.items.map((x) => x.priceNumber), [5200000], JSON.stringify(r.stats));
});

test('«Yanada arzonroq olish» faqat maishiy texnikada', () => {
  for (const title of ['Muzlatgich Artel HD 276', 'Стиральная машина LG F2J3 7 кг', 'Konditsioner Ziffler 12', 'Televizor Samsung 55"']) assert.strictEqual(ap.canAskCheaper({ title }), true, title);
  for (const title of ['Smartfon Samsung Galaxy A15', 'Перчатки нитриловые', 'Muzlatgich uchun stabilizator', 'Средство для стиральных машин', 'Кронштейн для телевизора 32-55']) assert.strictEqual(ap.canAskCheaper({ title }), false, title);
});

test('aqlli filtrlar: bir nechtasi birga ishlaydi, noma’lum qiymat «mos emas» deb olinmaydi', () => {
  const facets = sf.facetsFor('washing');
  const a = (title) => sf.attributesOf({ title, source: 'x' }, facets);
  const full = a('Стиральная машина LG F2J3HS0W 7 кг, инвертор, белый');
  const bare = a('Kir yuvish mashinasi Artel WM');
  const load = full.load[0];
  assert(load, JSON.stringify(full));
  assert.strictEqual(sf.matches(full, { load: [load], inverter: ['Inverter'] }), 'yes');
  assert.strictEqual(sf.matches(full, { load: ['boshqa'], inverter: ['Inverter'] }), 'no');
  assert.strictEqual(sf.matches(full, { load: ['boshqa', load] }), 'yes');
  assert.strictEqual(sf.matches(bare, { load: [load] }), 'unknown');
});

test('parametrlar: jadvaldan o‘qiladi, rasmiy manba ustun, sarlavhadan ham bo‘sh qaytmaydi', () => {
  const pairs = lib('page-text').extractSpecPairs('<table><tr><th>Общий объем</th><td>345 л</td></tr><tr><td>Цвет</td><td>Серый</td></tr></table>');
  assert(pairs.some((p) => /345/.test(p.value)), JSON.stringify(pairs));
  const ps = lib('product-specs');
  const merged = ps.mergeSpecs([{ label: 'Rangi', value: 'oq' }], [{ label: 'Rangi', value: 'kulrang' }, { label: 'Kafolat', value: '3 yil' }], true);
  assert.strictEqual(merged.filter((r) => r.label === 'Rangi').length, 1);
  assert.strictEqual(merged.find((r) => r.label === 'Rangi').value, 'kulrang');
  assert.strictEqual(merged.length, 2);
  const facts = lib('title-facts').factsFromTitle('Muzlatgich Artel HD 455 RWENE, 345 l, No Frost');
  assert(facts.length >= 3 && facts.some((r) => r.value === '345 litr'), JSON.stringify(facts));
});

test('jonli sinovda chiqqan xatolar: rakovina kir mashina emas, avtomobil changyutgichi uy changyutgichi emas', () => {
  const w = q.assessResults([
    it('Раковина над стиральной машиной, умывальник 55х60', 1452748, 'Glotr', 'https://glotr.uz/r-p-1/', 'glotr'),
    it('Стиральная машина Artel TG70FP 7 кг, голубой', 1399000, 'Alif Shop', 'https://alifshop.uz/moderated-offer/a', 'alif'),
  ], q.ruleIntent('kir yuvish mashinasi'), 'kir yuvish mashinasi');
  assert.deepStrictEqual(w.items.map((x) => x.priceNumber), [1399000], JSON.stringify(w.stats));
  const list = [
    it('Автомобильный пылесос 12v "Car Use Vacuum Cleaner"', 270000, 'Glotr', 'https://glotr.uz/c-p-1/', 'glotr'),
    it('Пылесос Samsung SC-5241 Синий 1800Вт', 1380892, 'Glotr', 'https://glotr.uz/c-p-2/', 'glotr'),
  ];
  assert.deepStrictEqual(q.assessResults(list, q.ruleIntent('changyutgich'), 'changyutgich').items.map((x) => x.priceNumber), [1380892]);
  assert(q.assessResults(list, q.ruleIntent('avtomobil changyutgich'), 'avtomobil changyutgich').items.some((x) => x.priceNumber === 270000));
});

test('parametrlar: ruscha nomlar o‘zbekchaga o‘tadi, zid sonlar va reklama qatorlari tashlanadi', () => {
  const rows = lib('product-specs').cleanRows(lib('page-text').extractSpecPairs(
    "<ul><li class='row'><div class='a'><span>Страна производства</span></div><div><span><a href='/x'>Узбекистан</a></span></div></li>" +
    "<li><div>Максимальная площадь помещения (кв.м)</div><div>50.1 - 70</div></li><li>Рекомендуемая площадь помещения(м²): 25</li>" +
    '<li>Мощность (BTU): 9</li><li>Уровень шума: 38 дБ</li></ul><table><tr><td>📦 Ichki sig‘imi</td><td>170 litr</td></tr></table>'));
  assert.deepStrictEqual(rows, [
    { label: 'Ishlab chiqarilgan mamlakat', value: 'O‘zbekiston' },
    { label: 'Sovutish quvvati (BTU)', value: '9 000' },
    { label: 'Shovqin darajasi', value: '38 dB' },
  ]);
});

test('birliksiz o‘lcham: «samsung televizor 55» faqat 55 dyuym, «konditsioner 12» faqat 12 lik; model raqami o‘lcham emas', () => {
  assert.deepStrictEqual(q.requestedSizes('samsung televizor 55'), ['55']);
  assert.deepStrictEqual(q.requestedSizes('iphone 15'), []);
  assert.deepStrictEqual(q.requestedSizes('muzlatgich artel hd 276'), []);
  const tv = q.assessResults([
    it('Телевизор Samsung 49N5500 Smart TV', 6466000, 'Glotr', 'https://glotr.uz/a-p-1/', 'glotr'),
    it('Телевизор Samsung UE55DU7100UXUZ, Черный', 7299000, 'Alif Shop', 'https://alifshop.uz/moderated-offer/b', 'alif'),
  ], q.ruleIntent('samsung televizor 55'), 'samsung televizor 55');
  assert.deepStrictEqual(tv.items.map((x) => x.priceNumber), [7299000], JSON.stringify(tv.stats));
  const ac = q.assessResults([
    it('Кондиционер Artel ART-12HE', 4000000, 'Glotr', 'https://glotr.uz/a-p-3/', 'glotr'),
    it('Кондиционер TCL 12 000 BTU', 4100000, 'Glotr', 'https://glotr.uz/a-p-4/', 'glotr'),
    it('Кондиционер Shivaki SIH1W09HE', 3300000, 'Glotr', 'https://glotr.uz/a-p-5/', 'glotr'),
  ], q.ruleIntent('konditsioner 12'), 'konditsioner 12');
  assert.deepStrictEqual(ac.items.map((x) => x.priceNumber).sort(), [4000000, 4100000], JSON.stringify(ac.stats));
});

test('bitta sahifa ikki manbadan kelsa bitta taklif bo‘ladi', () => {
  const r = q.assessResults([
    it('Xolodilnik Premier PRM-211TFDF/W', 3000000, 'Olcha', 'https://olcha.uz/ru/product/view/kholodilnik-premier-prm-211tfdfw', 'maxprofit'),
    it('Muzlatgich Premier PRM-211TFDF/W', 3000000, 'Olcha', 'https://olcha.uz/oz/product/view/kholodilnik-premier-prm-211tfdfw', 'olcha'),
  ], q.ruleIntent('muzlatgich'), 'muzlatgich');
  assert.strictEqual(r.items.length, 1);
});

test('model indeksi: bir harf farqi ham boshqa model', () => {
  const { modelCode } = lib('model-code');
  const c = (t) => modelCode(t)?.code;
  assert.strictEqual(c('Muzlatgich Artel HD 276 FN 212 l oq'), 'hd276fn');
  assert.strictEqual(c('Холодильник ARTEL HD-276FN, белый'), 'hd276fn');
  assert.strictEqual(c('Холодильник Artel HD276FND ECO, белый'), 'hd276fndeco');
  assert.strictEqual(c('Телевизор Samsung UE55DU7100UXUZ 55", Черный'), c('Televizor Samsung UE55DU7100UXCE'));
  assert.strictEqual(c('Стиральная машина 7 кг, белая'), undefined);
});

test('asaxiy: 2026-12 dagi kartochka tuzilishi o‘qiladi, aksessuar tashlanadi, tuzilish o‘zgarsa xato beriladi', () => {
  const { parseAsaxiyHtml } = lib('serpapi');
  const card = (slug, name, price, hidden = true) => `<div class="product__item product-card d-flex flex-column justify-content-between product-installment-item " data-actual-price="${price}"> <a href="/product/${slug}" class="product-card__link"> <div class="product__item-img swiper-container"> <img class="img-fluid" src="https://cdn.asaxiy.uz/asaxiy-content/product/main_image/desktop/${slug}.jpg.webp" itemprop="image" data-fallback="https://assets.asaxiy.uz/product/main_image/desktop/${slug}.jpg.webp"> </div> <div class="product__item-info"> <span class="product__item-price product-main-price-id-1">${price.toLocaleString('ru-RU')} so'm</span> <span class="product__item__info-title product-name-id-1"> ${name} </span> </div> </a> ${hidden ? `<span id="product_cart_data_1" data-name="${name}" data-price="${price}" data-old-price="0" hidden> </span>` : ''} </div>`;
  const r = parseAsaxiyHtml(card('m412', 'Muzlatgich Бирюса M412', 3089000) + card('hd', 'Muzlatgich Artel HD 276', 3500000, false) + card('barer', 'Muzlatgich uchun BARER hid yutuvchi Yesido EC33', 39000), 'muzlatgich', 'muzlatgich', 'Toshkent');
  assert.deepStrictEqual(r.map((x) => [x.title, x.priceNumber, x.link]), [
    ['Muzlatgich Бирюса M412', 3089000, 'https://asaxiy.uz/product/m412'],
    ['Muzlatgich Artel HD 276', 3500000, 'https://asaxiy.uz/product/hd'],
  ]);
  assert(r[0].thumbnail.endsWith('/m412.jpg.webp') && r[1].thumbnail.endsWith('/hd.jpg.webp'));
  assert.deepStrictEqual(parseAsaxiyHtml('<p>Hech narsa topilmadi</p>', 'muzlatgich', 'muzlatgich', 'Toshkent'), []);
  assert.throws(() => parseAsaxiyHtml('<div class="product__item v3"><b>Muzlatgich</b></div>', 'muzlatgich', 'muzlatgich', 'Toshkent'));
});

test('do‘kon sahifasidagi hamma taklif olinadi (eng arzoni oxirida bo‘lsa ham), lar — alohida tur', () => {
  const { parseAsaxiyHtml } = lib('serpapi');
  const html = Array.from({ length: 24 }, (_, i) => `<div class="product__item product-card"><a href="/product/t${i}"></a><span data-name="Televizor Artel A${32 + i}KH5000" data-price="${5000000 - i * 100000}" hidden></span></div>`).join('');
  const r = parseAsaxiyHtml(html, 'televizor', 'televizor', 'Toshkent');
  assert.strictEqual(r.length, 24);
  assert.strictEqual(Math.min(...r.map((x) => x.priceNumber)), 2700000);
  assert.strictEqual(ap.classifyTitle('Lar muzlatgichi Magna BD-200').type.key, 'freezer');
  assert.strictEqual(ap.classifyTitle('Muzlatgichlar Artel').type.key, 'fridge');
});

test('modelsiz umumiy e’lon eng arzon bo‘lib chiqmaydi', () => {
  const r = q.assessResults([
    it('Кондиционеры нового поколения', 2800000, 'Glotr', 'https://glotr.uz/a-p-1/', 'glotr'),
    it('Кондиционер Shivaki Breeze SIH1W09HE', 3388000, 'Glotr', 'https://glotr.uz/a-p-2/', 'glotr'),
    it('Кондиционеры Artel', 4000000, 'Glotr', 'https://glotr.uz/a-p-3/', 'glotr'),
  ], q.ruleIntent('konditsioner'), 'konditsioner');
  assert.deepStrictEqual(r.items.map((x) => x.priceNumber), [3388000, 4000000], JSON.stringify(r.stats));
});

test('parametrlar: glotr tavsifidagi kodlangan matn, "nomi - qiymat" va ketma-ket qatorlar o‘qiladi', () => {
  const pt = lib('page-text'); const ps = lib('product-specs');
  const enc = (t) => t.replace(/[А-Яа-яЁё]/g, (c) => `&#${c.charCodeAt(0)};`);
  const rows = (inner) => Object.fromEntries(ps.cleanRows(pt.extractSpecPairs(pt.decodeLetters(enc(`<div class='editor-content'>${inner}</div>`)))).map((r) => [r.label, r.value]));
  const a = rows('<p>Характеристики</p><ul><li>Вес: 45 кг</li><li>Общий объем: 212 л</li></ul>');
  assert.strictEqual(a['Umumiy hajm'], '212 litr'); assert.strictEqual(a['Og‘irligi'], '45 kg');
  const b = rows('<p><strong>Общие характеристики</strong></p><p>Общий полезный объем</p><p>212 л </p><p>Технология NO FROST</p><p>нет</p><p><strong>Энергопотребление</strong></p><p>Энергопотребление в год</p><p>219 кВт / ч</p><p><strong>Морозильная камера</strong></p><p>Объем морозильной камеры</p><p>46 л</p><p>Высокая энергоэффективность</p><p>Светодиодная подсветка</p>');
  assert.strictEqual(b['Foydali hajm'], '212 litr'); assert.strictEqual(b['No Frost'], 'Yo‘q'); assert.strictEqual(b['Muzlatish kamerasi hajmi'], '46 litr');
  assert(!Object.values(b).some((v) => /подсветка|объем/i.test(v)), JSON.stringify(b));
  const t = rows('<p>Характеристики</p><table><tr><td>Энергопотребление</td><td> </td></tr><tr><td>Холодильная камера</td><td> </td></tr><tr><td>Вес</td><td>46 кг</td></tr></table>');
  assert.deepStrictEqual(t, { 'Og‘irligi': '46 kg' });
  const c = rows('<p>Общие характеристики</p><p>Общий полезный объем, л - 212</p><p>Уровень шума, дБ - 42</p>');
  assert.deepStrictEqual(c, { 'Foydali hajm': '212 litr', 'Shovqin darajasi': '42 dB' });
});

const rowsOf = (html) => Object.fromEntries(lib('product-specs').cleanRows(lib('page-text').extractSpecPairs(html)).map((r) => [r.label, r.value]));

test('parametrlar: Texnomart, Asaxiy, Olcha, MediaPark va Artel do‘koni sahifalari o‘qiladi', () => {
  const tx = (l, v) => `<div class="list__item"><div class="list__name f-14"><span class="mr-1.5">${l}</span><!----></div><div class="list__value letter-2">${v}</div></div>`;
  const a = rowsOf(tx('Og&#39;irligi (kg)', '31') + tx('Invertorli kompressor turi', 'Мavjud emas') + tx("O&#39;lchamlari (BxExU) sm", '85x55.4x57') + tx('Muzlatgichi hajmi', '50 l dan kam') + tx('Umumiy hajmi', '105 l') + tx('Energiya sarfi yilda', '215 kVts/yiliga'));
  assert.deepStrictEqual(a, { 'Og‘irligi': '31 kg', Inverter: 'Yo‘q', 'O‘lchamlari': '85 × 55.4 × 57 sm (balandligi × eni × uzunligi)', 'Umumiy hajm': '105 litr', 'Energiya sarfi': '215 kVt·soat/yil' });
  const as = (l, v) => `<tr> <td class="text-left" style="x">${l}</td> <td class="text-right"> <a href="/p"> ${v} </a> <br> </td> </tr>`;
  const b = rowsOf(`<div id="characteristics-content"><table><tbody>${as('Umumiy hajmi, L', '90 L')}${as('Muzlatgich kamerasining hajmi', '8 л')}${as('Muzlatkich kamerasining hajmi', '82 л')}${as('Sovutgichning aniq hajmi', '-')}${as('O‘lcham', 'ШхВхГ 45х82х47 см')}</tbody></table></div>`);
  assert.deepStrictEqual(b, { 'Umumiy hajm': '90 litr', 'O‘lchamlari': '45 × 82 × 47 sm (eni × balandligi × chuqurligi)' });
  const ol = (l, v) => `<div class="params__row" data-v-1><div class="params__col" data-v-1><span data-v-1>${l}</span></div><div class="params__col" data-v-1><span data-v-1>${v}</span></div></div>`;
  const c = rowsOf(`<div class="product-params product-details__params params"><div class="params__content"><!--[--><div class="params__head">Umumiy</div>${ol('Energiya samaradorligi', 'Klass A+')}${ol('Muzlatish kamerasi', 'Tepada')}</div></div>${ol('Boshqa mahsulot', '5')}`);
  assert.deepStrictEqual(c, { 'Energiya sinfi': 'A+', 'Muzlatish kamerasi joylashuvi': 'Yuqorida' });
  const mp = (l, v) => `<li class="grid"><span class="g">${l}</span><div class="flex"><div class="flex-1">${v}</div></div></li>`;
  const d = rowsOf(`<ul>${mp('Katalog', '<a>Telefon</a>')}</ul><h2 class="t">Характеристики</h2><ul>${mp('Cтрана производства', '<span>Узбекистан</span>')}${mp('Объем холодильной камеры(л)', '<span>82</span>')}${mp('Тип компрессора', '<a href="/x">Обычный</a>')}</ul>`);
  assert.deepStrictEqual(d, { 'Ishlab chiqarilgan mamlakat': 'O‘zbekiston', 'Sovutish kamerasi hajmi': '82 litr', 'Kompressor turi': 'Oddiy' });
  const pt = lib('page-text');
  assert.strictEqual(pt.artelShopApi(new URL('https://shop.artelelectronics.com/ru/product/a32?slug=tv-1')), 'https://shop-api.artelelectronics.com/api/v1/products/a32/');
  const json = { variants: [{ slug: 'boshqa', all_characteristics: [{ all_characteristics_items: [{ key: 'Вес', value: '9 кг' }] }] }, { slug: 'tv-1', title: 'Artel A32', all_characteristics: [{ title: 'x', all_characteristics_items: [{ key: 'Вес', value: '4 кг' }, { key: 'Цвет', value: null }] }] }] };
  assert.deepStrictEqual(rowsOf(pt.artelShopHtml(json, 'tv-1')), { 'Og‘irligi': '4 kg' });
  assert.deepStrictEqual(rowsOf(pt.artelShopHtml({ error_message: null, data: json }, 'tv-1')), { 'Og‘irligi': '4 kg' });
  assert.strictEqual(pt.artelShopHtml(json, 'yoq'), null);
  const one = lib('product-specs').cleanRows([['Yillig energiya iste\'moli', '250 kVt·soat'], ['Yillik energiya sarfi', '250 kVt·soat'], ['Energiya samaradorlik sinfi', 'A+'], ['Energiya sinfi', 'A+'], ['Javonlar soni', '3'], ['Tokchalar soni', '3'], ['Расположение', 'снизу'], ['Joylashuvi', 'Pastda'], ['Javon materiali', 'kalyo (zakalennoye) shisha']].map(([label, value]) => ({ label, value })));
  assert.deepStrictEqual(one.map((r) => `${r.label}=${r.value}`), ['Energiya sarfi=250 kVt·soat', 'Energiya sinfi=A+', 'Tokchalar soni=3', 'Muzlatish kamerasi joylashuvi=Pastda', 'Tokchalar materiali=Toblangan shisha']);
});

test('parametrlar: "Производитель: Узбекистан" brend emas; ikki do‘konning o‘lcham va hajmi aralashtirilmaydi', () => {
  const { normalizeSpec } = lib('spec-names'); const { mergeSpecs } = lib('product-specs');
  assert.deepStrictEqual(normalizeSpec('Производитель', 'Узбекистан'), { label: 'Ishlab chiqarilgan mamlakat', value: 'O‘zbekiston' });
  assert.deepStrictEqual(normalizeSpec('Производитель', 'Artel'), { label: 'Brend', value: 'Artel' });
  assert.deepStrictEqual(normalizeSpec('Установка', 'отдельно стоящая'), { label: 'O‘rnatish turi', value: 'Alohida turadigan' });
  const r = (o) => Object.entries(o).map(([label, value]) => ({ label, value }));
  const base = r({ 'Umumiy hajm': '90 litr', 'O‘lchamlari': '45 × 82 × 47 sm' });
  const bad = mergeSpecs(base, r({ 'Umumiy hajm': '82 litr', 'Muzlatish kamerasi hajmi': '8 litr', Eni: '60 sm', Rangi: 'Oq' }), false);
  assert.deepStrictEqual(bad.map((x) => x.label), ['Umumiy hajm', 'O‘lchamlari', 'Rangi']);
  const good = mergeSpecs(base, r({ 'Umumiy hajm': '90 l', 'Muzlatish kamerasi hajmi': '8 litr' }), false);
  assert.deepStrictEqual(good.map((x) => x.label), ['Umumiy hajm', 'O‘lchamlari', 'Muzlatish kamerasi hajmi']);
  const off = mergeSpecs(base, r({ 'Umumiy hajm': '88 litr' }), true);
  assert.deepStrictEqual(off.map((x) => x.value), ['45 × 82 × 47 sm', '88 litr']);
});

test('parametrlar: konditsionerda elektr sarfi sovutish quvvati bo‘lib ko‘rsatilmaydi', () => {
  const clean = (rows) => lib('product-specs').cleanRows(rows.map(([label, value]) => ({ label, value }))).map((r) => `${r.label}=${r.value}`);
  assert.deepStrictEqual(clean([['Потребляемая мощность (охлаждение), Вт', '1200'], ['Потребляемая мощность при обогреве', '1085 Вт'], ['Холодопроизводительность', '3,51 кВт'], ['Теплопроизводительность', '3,51 кВт'], ['Уровень шума внутреннего / внешнего блока', '38/52']]),
    ['Elektr sarfi (sovutish)=1200 Vt', 'Elektr sarfi (isitish)=1085 Vt', 'Sovutish quvvati=3,51 kVt', 'Isitish quvvati=3,51 kVt', 'Shovqin darajasi (ichki/tashqi blok)=38/52']);
  assert.deepStrictEqual(clean([['Площадь помещения', '35 м²'], ['Мощность охлаждения', '1200 Вт'], ['Холодопроизводительность', '3,51 кВт'], ['Мощность охлаждения', '3510 Вт']]), ['Xona maydoni=35 m²', 'Sovutish quvvati=3,51 kVt']);
  assert.deepStrictEqual(clean([['Мощность охлаждения', '100 Вт']]), ['Sovutish quvvati=100 Vt']);
});

test('parametrlar: qiymati parametrga mos kelmaydigan (siljigan) qatorlar tashlanadi', () => {
  const clean = (rows) => lib('product-specs').cleanRows(rows.map(([label, value]) => ({ label, value }))).map((r) => `${r.label}=${r.value}`);
  assert.deepStrictEqual(clean([['Хладагент', 'Электропитание, В/Гц/Ф:220/50/1'], ['Климатический класс', 'Функции Timer/Sleep'], ['Вес', '0.96"'], ['Количество компрессоров', 'tomchilik'], ['Мощность всасывания', '2000 Вт'], ['Класс энергопотребления', '370 kVt/soat'], ['Объем', '200-299 l']]), []);
  assert.deepStrictEqual(clean([['Хладагент', 'R600a'], ['Климатический класс', 'N, ST'], ['Мощность всасывания', '420 Вт'], ['Класс энергопотребления', 'А+'], ['Quvvati', '12 BTU'], ['Энергопотребление', '270 кВтч/год']]),
    ['Sovutish moddasi=R600a', 'Iqlim sinfi=N, ST', 'So‘rish quvvati=420 Vt', 'Energiya sinfi=A+', 'Sovutish quvvati (BTU)=12 000', 'Energiya sarfi=270 kVt·soat/yil']);
});

test('parametrlar: Artel Marvarid — quvvat BTU va kVt da alohida, birligi nomda bo‘lsa ham yo‘qolmaydi', () => {
  const clean = (rows) => lib('product-specs').cleanRows(rows.map(([label, value]) => ({ label, value }))).map((r) => `${r.label}=${r.value}`);
  const page = (btu, c, h) => [['Холодопроизводительность, BTU', btu], ['Холодопроизводительность, кВт (не менее)', c], ['Теплопроизводительность, BTU', btu], ['Теплопроизводительность, кВт (не менее)', h], ['Потребляемая мощность (охлаждение), Вт', '1200']];
  assert.deepStrictEqual(clean(page('12000', '3.51', '3.51')), ['Sovutish quvvati (BTU)=12 000', 'Sovutish quvvati=3.51 kVt', 'Isitish quvvati (BTU)=12 000', 'Isitish quvvati=3.51 kVt', 'Elektr sarfi (sovutish)=1200 Vt']);
  assert.deepStrictEqual(clean(page('2000-12500', '3.5', '3.6')).slice(0, 4), ['Sovutish quvvati (BTU)=2 000-12 500', 'Sovutish quvvati=3.5 kVt', 'Isitish quvvati (BTU)=2 000-12 500', 'Isitish quvvati=3.6 kVt']);
  assert.deepStrictEqual(clean([['ВTU', '12000'], ['Bluetooth', '5.0'], ['Diagonal', '43"'], ['Диагональ', '43"'], ['Yuklash miqdori (quritish)', '0 kg']]), ['Sovutish quvvati (BTU)=12 000', 'Bluetooth=5.0', 'Ekran diagonali=43"']);
  const twice = lib('product-specs').cleanRows(lib('product-specs').cleanRows([{ label: 'Холодопроизводительность, BTU', value: '12000' }]));
  assert.deepStrictEqual(twice, [{ label: 'Sovutish quvvati (BTU)', value: '12 000' }]);
});

test('parametrlar: glotr oddiy matnli tavsifidan ham faqat nomi ma’lum parametrlar o‘qiladi', () => {
  const rows = (inner) => rowsOf(`<div class='editor-content'>${inner}</div>`);
  assert.deepStrictEqual(rows('<p>Тип кондиционера&nbsp; &nbsp; &nbsp; &nbsp;настенная сплит-система</p><p>Потребляемая мощность кондиционера при охлаждении&nbsp; &nbsp; &nbsp; 1090 Вт</p><p>Мощность кондиционера в режиме охлаждения&nbsp; &nbsp; &nbsp; 3250 Вт</p>'),
    { 'Konditsioner turi': 'Devoriy split-tizim', 'Elektr sarfi (sovutish)': '1090 Vt', 'Sovutish quvvati': '3250 Vt' });
  assert.deepStrictEqual(rows('<p>Компактные размеры<br>Класс энергопотребления А+<br>Материал полок закаленное стекло<br>Полезный объем 175 л<br>Три полки, пять дверных полок</p>'),
    { 'Energiya sinfi': 'A+', 'Tokchalar materiali': 'Toblangan shisha', 'Foydali hajm': '175 litr' });
  assert.deepStrictEqual(rows('<h2>Используемый кофе</h2><p>&nbsp; молотый / зерновой Тип управления сенсорное Мощность &nbsp; 1500 Вт Объем &nbsp; 1.8 л Максимальное давление &nbsp; 15 бар Манометр &nbsp; нет Подача горячей воды есть Вес 7.3 кг</p>')['Quvvat'], '1500 Vt');
  assert.deepStrictEqual(rows('<p>Мы доставим за 2 дня. В 2024 году выпущено 500 штук. Звоните!</p>'), {});
});

test('model kaliti: o‘lcham va bozor belgisi model emas; Pro alohida; bir nomning turli yozilishi bitta kalit', () => {
  const { modelCode, nameKey, sameName } = lib('model-code');
  assert.strictEqual(modelCode('Xiaomi Smart Air Fryer 6.5L EU'), null);
  assert.strictEqual(modelCode('Midea Cold Low Voltage 145V-265V - 18'), null);
  assert.notStrictEqual(modelCode('Hisense 55E7Q Pro televizor').code, modelCode('Hisense 55E7Q').code);
  assert.strictEqual(modelCode('Shivaki US55H3501 Ultra HD 4K').code, 'us55h3501');
  assert.strictEqual(nameKey('Кондиционер Gree Bora 12'), nameKey('Gree Bora 12 konditsioner')); assert(nameKey('Кондиционер Gree Bora 12'));
  assert.notStrictEqual(nameKey('Кондиционер Gree Bora 12'), nameKey('Кондиционер Gree Bora Inverter 12'));
  assert(sameName('Купить кондиционер Gree Bora 12 белый в Ташкенте', 'Konditsioner Gree Bora 12'));
  assert(!sameName('Кондиционер Gree Bora 12 Inverter', 'Konditsioner Gree Bora 12'));
  assert(!sameName('Кондиционеры Gree Bora 9, 12, 18', 'Konditsioner Gree Bora 12'));
});

test('parametrlar: qo‘lda to‘plangan modellar — manbasi bor, kaliti to‘g‘ri, hamma qatori tekshiruvdan o‘tadi', () => {
  const seed = require('../src/data/model-specs.json');
  const { seedRows } = lib('product-specs');
  const { modelCode } = lib('model-code');
  assert(Object.keys(seed).length > 50);
  for (const [key, { sources, rows }] of Object.entries(seed)) {
    // Uch xil kalit: "brend|indeks", "brend|nom so'zlari" va brendi ro'yxatda yo'q buyumning to'liq nomi
    const [brand, code] = key.includes('|') ? key.split('|') : ['nom', key];
    assert(sources.length && sources.every((u) => /^https:\/\/[^/]+\/.+/.test(u)), key);
    assert(/^[a-z]+$/.test(brand) && /^[a-z0-9.~ ]+(_\d+l)?$/.test(code), key);
    const out = seedRows(key);
    assert(out.length >= rows.length - 1, `${key}: ${rows.length} → ${out.length}`);
    for (const r of out) assert(!/[а-яё]/i.test(r.label + r.value), `${key}: ${r.label}=${r.value}`);
    for (const [l, v] of rows) assert(!/\d[.,]\d{3}/.test(v), `${key}: ${l}=${v} — ikkitadan ortiq kasr xona`);
    // Rasmiy sahifada ham boshqa o'lchamning sonlari turishi mumkin (Shivaki Elegant 18 → 12000 BTU)
    const size = Number((code.replace(/\br\d+\w?\b/g, '').match(/(?<!\d)(07|09|12|18|24|30|36|48|60)(?!\d)/) ?? [])[1]) * 1000;
    for (const [l, v] of size ? rows : []) {
      const btu = /BTU/.test(l) ? parseFloat(v) : /^(Холодо|Тепло)производительность$/.test(l) ? parseFloat(v) * 3412 : 0;
      if (btu) assert(Math.abs(btu / size - 1) <= (/^Тепло/.test(l) ? 0.4 : 0.3), `${key}: ${l}=${v} nomdagi o‘lchamga zid`);
    }
  }
  assert.strictEqual(modelCode('Холодильник Beko B1RCNK362S').code, 'b1rcnk362s');
});

test('parametrlar: operatsion tizim tikuv operatsiyasi, gramm yil bo‘lib qolmaydi; umumiy va foydali hajm alohida', () => {
  const clean = (rows) => lib('product-specs').cleanRows(rows.map(([label, value]) => ({ label, value }))).map((r) => `${r.label}=${r.value}`);
  assert.deepStrictEqual(clean([['Операционная система', 'webOS 24'], ['Количество операций', '21'], ['Паровой удар', '250 г'], ['Гарантия', '1 г'], ['Год выпуска', '2024 г.'], ['Объем пылесборника', '400 мл'], ['Объем контейнера для воды', '300 мл']]),
    ['Operatsion tizim=webOS 24', 'Tikuv operatsiyalari soni=21', 'Bug‘ zarbi=250 g', 'Kafolat=1 yil', 'Ishlab chiqarilgan yil=2024 yil', 'Chang idishi hajmi=400 ml', 'Suv idishi hajmi=300 ml']);
  assert.deepStrictEqual(clean([['Общий объем', '387 л'], ['Полезный объем', '367 л'], ['Полезный объем холодильной камеры', '269 л'], ['Полезный объем морозильной камеры', '98 л'], ['Уровень шума при стирке', '52 дБ'], ['Уровень шума при отжиме', '73 дБ'], ['Размеры наружного блока', '770x545x288 мм']]),
    ['Umumiy hajm=387 litr', 'Foydali hajm=367 litr', 'Sovutish kamerasi hajmi=269 litr', 'Muzlatish kamerasi hajmi=98 litr', 'Shovqin (yuvish)=52 dB', 'Shovqin (siqish)=73 dB', 'Tashqi blok o‘lchamlari=770 × 545 × 288 mm']);
  assert.deepStrictEqual(clean([['Tikuv operatsiyalari soni', 'Android 11'], ['Bug‘ zarbi', '250 yil']]), []);
});

test('yopilgan do‘kon havolasi (zoodmall) natijalarga chiqmaydi', () => {
  const r = q.assessResults([
    it('Muzlatgich Artel HD 276 FN', 3000000, 'ZoodMall', 'https://www.zoodmall.uz/uz/product/1/', 'serpapi'),
    it('Muzlatgich Artel HD 276 FN oq', 3100000, 'Texnomart', 'https://texnomart.uz/product/detail/1/', 'serpapi'),
  ], { ...q.ruleIntent('Artel HD 276 muzlatgich'), source: 'llm' });
  assert.deepStrictEqual(r.items.map((x) => x.source), ['Texnomart']);
});

test('model kaliti: "X10+" va "X10", "2 Pro+" va "2 Pro", 80 va 100 litrli isitgich — alohida; A+ sinfi indeks emas', () => {
  const { modelStoreKey: k } = lib('product-specs');
  const { modelCode, plusWord } = lib('model-code');
  assert.notStrictEqual(k('Робот-пылесос Xiaomi Robot Vacuum X10+'), k('Робот-пылесос Xiaomi Robot Vacuum X10'));
  assert.strictEqual(k('Робот-пылесос Xiaomi Robot Vacuum X10+'), k('Robot changyutgich Xiaomi Robot Vacuum X10 Plus'));
  assert.notStrictEqual(k('Xiaomi Robot Vacuum 2 Pro+'), k('Xiaomi Robot Vacuum 2 Pro'));
  assert.notStrictEqual(k('Водонагреватель Royal R WH 2.0 80L'), k('Водонагреватель Royal R WH 2.0 100L'));
  assert.strictEqual(plusWord('Холодильник Artel HD276FN A+ белый'), 'Холодильник Artel HD276FN A+ белый');
  assert.strictEqual(modelCode('Philips AC2729/10 2 in 1 iqlim kompleksi').code, 'ac272910');
});

test('havola: turkum, brend yoki boshqa mahsulot sahifasiga olib boradigan AI taklifi chiqmaydi, to‘g‘risi qoladi', () => {
  const { badOfferLink } = lib('offer-link');
  const kind = (title, url, aiFound = true) => badOfferLink({ title, url: `https://${url}`, aiFound });
  for (const url of [
    'asaxiy.uz/product/bytovaya-tehnika/kuhnya/aerogrili', 'asaxiy.uz/product/klimaticheskaya-tehnika/kondicionery/page=4', 'asaxiy.uz/product/bytovaya-tehnika/brand=artel',
    'asaxiy.uz/product/brand/kenwood?id=45&page=1', 'asaxiy.uz/product?key=fen', 'mediapark.uz/products/category/91', 'mediapark.uz/blog/post/kak-vybrat-fen-dlia-volos',
    'texnomart.uz/ru/katalog/multivarki/', 'olcha.uz/ru/manufacturer/artel/dukhovye-shkafy', 'glotr.uz/morozilniki-v-tashkente/', 'uzum.uz/uz/shop/hofmann', 'uzum.uz/uz/landing/birthday',
    'elmakon.uz/bytovaya-tehnika-ru/kondicionery/samsung/', 'elmakon.uz/philips-ru/', 'elmakon.uz/elmakon/?category_id=391', 'alifshop.uz/ru/partners/mobs/ventilyatory', 'idea.uz/category/muzlatgichlar',
  ]) assert.strictEqual(kind('Samsung RB33 muzlatgich', url), 'listing', url);
  for (const [title, url] of [
    ['Suv kuleri Goodwell GW-3700B', 'asaxiy.uz/product/kuler-dlya-vody-mega-umk-505'], ['Muzlatgich Shivaki HD-341FN', 'asaxiy.uz/product/holodilnik-beko-cnkl-7321'],
    ['Avalon RF-81WC sovutgichi', 'asaxiy.uz/product/holodilnik-avalon-rf-425hs'], ['Сушильная машина BOSCH WTN85423ME 8кг', 'mediapark.uz/products/view/stiralno-sushilnaya-samsung-wd10t654cbh-ld-12937'],
    ['Blender Bosch MMBV625M', 'asaxiy.uz/product/blender-bosch-mmb65g5m'], ['Робот-пылесос Polaris PVCR 3600 WIFI IQ Home', 'mediapark.uz/products/view/pylesos-polaris-pvcs-1102-handstickpro-7971'],
    ['Холодильник Artel HD 117 RN', 'asaxiy.uz/product/holodilnik-artel-hs-117-rn'], ['Konditsioner Samsung AR12BSFCMWKX', 'asaxiy.uz/product/samsung-refrigerator-rb29fsrndsa'],
    ['Плита электрическая HANSA FCEW53001', 'creditasia.uz/uz/product/plita-elektricheskaya-hansa-fcew67033010/'], ['Haier ES80H-D3 80 L suv isitgichi', 'asaxiy.uz/product/vodonagrevatel-haier-es80v-a3-80l-dlya-rassrochki-v-oblast'],
    ['Погружной блендер Gorenje HBC807QB', 'uzum.uz/ru/product/pogruzhnoj-blender-gorenje-hbc804qw-1843570?skuId=6445220'], ['Кулер для воды Artel WD3996 B', 'mediapark.uz/products/view/kuler-dlya-vody-artel-1745-b-16984'],
    ['Blender Bosch MMBV625M', 'mediapark.uz/products/view/blender-bosch-mmb65g5m-8128/characteristics'], ['Фен Rowenta CV7930F0', 'mediapark.uz/products/view/fen-rowenta-cv8810f0-17029/available-shops'],
  ]) assert.strictEqual(kind(title, url), 'other', url);
  for (const [title, url, ai] of [
    ['Холодильник Artel HD316FND ECO', 'olcha.uz/ru/product/view/klaviatura-i-mys-rapoo-nx2000', false], ['Кондиционер Shivaki S32HY10', 'glotr.uz/televizor-shivaki-s75lu7500-p-100001/', false],
    ['Goodwell GW-1600BI Dispenseri', 'texnomart.uz/product/detail/359510/'], ['Вытяжка Artel ART-0860 Prima', 'mediapark.uz/products/view/4644'],
    ['Пылесос Samsung SC20M2560CP', 'elmakon.uz/bytovaya-tehnika-ru/vcsc20m2560cp-pylesos-samsung/'], ['Газовая плита Artel Apetito G Lite (White)', 'elmakon.uz/tehnika-dlya-kuhni/apetito-g-lite-belyy-gazovaya-plita-artel/'],
    ['Кулер для воды Artel ART-1745 B', 'mediapark.uz/products/view/kuler-dlya-vody-artel-1745-b-16984'], ['Кондиционер Hofmann Moon Inverter 12 Gold', 'mediapark.uz/products/view/konditsioner-hofmann-moon-gold-inv-12-7185'],
    ['Beko RCNK365E20ZXR sovutgichi', 'asaxiy.uz/product/holodilnik-beko-rcnk365e20zxr'], ['Утюг Philips DST5020/26', 'elmakon.uz/bytovaya-tehnika-ru/dst5020-26-parovoy-utyug-philips/'],
    ['Вытяжка Artel ART-0860 Prima (White, Brown)', 'asaxiy.uz/product/bytovaya-tehnika/vytyazhki/vytyazhka-artel-art-0860-prima-white-brown?language=ru'],
    ['Шуруповерт Bosch GSR 120', 'asaxiy.uz/product/dyuymovyi-shurupovert-bosch'], ['Noutbuk Lenovo 15AMN8', 'mediapark.uz/products/view/noutbuk-lenovo-ideapad-slim-82xq00k3-20111'],
    ['Кондиционер AVTECH F2-7110T', 'glotr.uz/kondicioner-avtech-f2-7110t-p468429/'], ['Холодильник Hofmann RF251CDBS', 'glotr.uz/holodilnik-hofmann-rf251cdbs-p797670/'],
    ['Smart soat Mibro Watch GS', 'asaxiy.uz/product/smart-chasy-mibro-watch-gs'], ['Фен Rowenta CV7930F0', 'mediapark.uz/products/view/fen-rowenta-cv7930f0-17030/characteristics'],
  ]) assert.strictEqual(kind(title, url, ai), null, url);
});

test('parametrlar: turkum sahifasi va undan saqlangan qatorlar ishlatilmaydi; sahifa aynan shu model haqida bo‘lishi shart', () => {
  const { isListingUrl, storedRows, pageIsAbout } = lib('product-specs');
  const bad = 'https://texnomart.uz/katalog/kondicionery-split-sistemy/';
  assert(isListingUrl(bad) && isListingUrl('https://mediapark.uz/products/category/morozilniki-910/morozilniki-artel-179') && !isListingUrl('https://texnomart.uz/product/detail/87198/'));
  const specs = [{ label: 'Elektr sarfi', value: '1200/955 Vt' }];
  assert.deepStrictEqual(storedRows({ specs, sources: [{ url: bad, official: false }] }), []);
  assert.strictEqual(storedRows({ specs, sources: [{ url: 'https://texnomart.uz/product/detail/1/', official: false }] }).length, 1);
  const h1 = (t) => `<h1 class="x">${t}</h1>`;
  assert(!pageIsAbout(h1('Split-tizim kondisionerlar'), 'Konditsioner Samsung AR18TSGYAWKU'));
  assert(pageIsAbout(h1('Goodwell GW-1600BI Dispenseri'), 'Goodwell GW-1600BI Dispenseri'));
  assert(pageIsAbout(h1('Климатический комплекс 2 в 1 Philips АС2729/10'), 'Philips AC2729/10 2 in 1 iqlim kompleksi'));
  assert(pageIsAbout(h1('Газовая плита Vesta AK-10 ГП, серый'), 'Gazovaya plita Vesta AK-10 GP'));
  assert(!pageIsAbout(h1('Холодильник Artel HD276FND'), 'Холодильник Artel HD276FN'));
  assert(!pageIsAbout(h1('Водонагреватель Royal R WH 2.0 100L'), 'Водонагреватель Royal R WH 2.0 80L'));
  assert(!pageIsAbout(h1('Робот-пылесос Xiaomi Robot Vacuum X10+'), 'Робот-пылесос Xiaomi Robot Vacuum X10'));
});

test('parametrlar: yetkazib berish va narx matni parametr emas; blender motori "siqish tezligi" emas', () => {
  const clean = (rows) => lib('product-specs').cleanRows(rows.map(([label, value]) => ({ label, value }))).map((r) => `${r.label}=${r.value}`);
  assert.deepStrictEqual(clean([['Toshkent shahri', '72 soat ichida'], ['Viloyatlar', '5–7 kun ichida'], ['Tovar nomi', 'Narxi'], ['Доставка', 'бесплатно'], ['Quvvat', '85 Vt']]), ['Quvvat=85 Vt']);
  assert.deepStrictEqual(clean([['Скорость вращения', '28000 об/мин']]), ['Aylanish tezligi=28000 ayl/daq']);
  assert.deepStrictEqual(clean([['Siqish tezligi', '28000'], ['Расположение', 'внутри']]), ['Aylanish tezligi=28000 ayl/daq']);
  assert.deepStrictEqual(clean([['Скорость вращения', '1400 об/мин'], ['Расположение', 'отдельно стоящая'], ['3D', 'нет']]), ['Siqish tezligi=1400 ayl/daq', 'O‘rnatish turi=Alohida turadigan', '3D=Yo‘q']);
});

test('parametrlar: faqat kafolat, mamlakat va og‘irlik bilan model to‘liq hisoblanmaydi', () => {
  const { isEnough } = lib('product-specs');
  const rows = (...l) => l.map((label) => ({ label, value: '1' }));
  const weak = ['Kafolat', 'Ishlab chiqarilgan mamlakat', 'Og‘irligi', 'Seriya', 'Korpus materiali', 'Rangi', 'Komplekt', 'Displey', 'Taymer'];
  for (const t of ['hair', 'sewing', 'iron', 'toaster', 'ac']) assert(!isEnough(t, rows(...weak)), t);
  assert(isEnough('hair', rows(...weak, 'Quvvat')));
  assert(!isEnough('sewing', rows('Quvvat', 'Kafolat', 'Og‘irligi')));
});

test('parametrlar: eski kalitdagi ma’lumot yangi kalitga faqat bitta modelniki bo‘lsa ko‘chadi', () => {
  const { groupModels, rowsOfGroup } = lib('product-specs');
  const offers = ['Кондиционер Gree Bora 12', 'Gree Bora 12 konditsioner', 'Робот-пылесос Xiaomi Robot Vacuum S40C EU, white', 'Телевизор Hisense 55E7Q', 'Телевизор Hisense 55E7Q Pro', 'Водонагреватель Royal R WH 2.0 80L']
    .map((title, i) => ({ category_key: null, title, url: `https://texnomart.uz/product/detail/${i}/` }));
  const groups = groupModels(offers);
  const of = (t) => groups.find((g) => g.title === t);
  const db = { 'gree bora 12 konditsioner': [{ label: 'Quvvat', value: '1085 Vt' }, { label: 'Rangi', value: 'Oq' }], 'm:xiaomi|s40ceu': [{ label: 'Quvvat', value: '45 Vt' }], 'm:hisense|55e7q': [{ label: 'Quvvat', value: '200 Vt' }] };
  const rows = (t) => rowsOfGroup(of(t), (k) => db[k] || []).map((r) => `${r.label}=${r.value}`);
  assert.deepStrictEqual(rows('Кондиционер Gree Bora 12'), ['Quvvat=1085 Vt']);
  assert.deepStrictEqual(rows('Робот-пылесос Xiaomi Robot Vacuum S40C EU, white'), ['Quvvat=45 Vt']);
  assert.deepStrictEqual(rows('Телевизор Hisense 55E7Q Pro'), []);
  // Hajmsiz eski kalit (80 va 100 litrlikka umumiy) o'qilmaydi, hajmi yozilgani o'qiladi
  assert.deepStrictEqual(of('Водонагреватель Royal R WH 2.0 80L').aliases.filter((a) => a.startsWith('m:')), ['m:royal|rwh2080l']);
});

test('model kaliti: bitta modelning turlicha yozilishi bitta guruh; boshqa seriya, tur va Pro alohida', () => {
  const { groupModels, modelStoreKey, pageIsAbout } = lib('product-specs');
  const { sameName } = lib('model-code');
  const group = (...titles) => groupModels(titles.map((title, i) => ({ category_key: null, title, url: `https://texnomart.uz/product/detail/${i}/` })));
  const one = (...t) => { const g = group(...t); assert.strictEqual(g.length, 1, `${t.join(' / ')} → ${g.map((x) => x.key).join(', ')}`); };
  one('Очиститель воздуха Artel AP 151', 'Artel Ap 151 havo tozalagichi');
  one('Газовая плита Vesta AK-00 GP', 'Gaz plita Vesta Ak 00 Gp');
  one('Микроволновая печь Artel MWM 0120', 'Artel Mwm 0120 Solo mikroto‘lqinli pech');
  const apart = (...t) => assert.strictEqual(group(...t).length, t.length, `${t.join(' / ')} → ${group(...t).map((x) => x.key).join(', ')}`);
  apart('Changyutgich Artel VCC 0120', 'Changyutgich Artel Vcc 0120 Eco');
  apart('Кондиционер Gree BORA 12 INVERTER (Wi-Fi)', 'Кондиционер Gree BORA 12');
  apart('Кондиционер Gree PULAR 18 Inventer Wi-Fi', 'Кондиционер Gree Pular 18', 'Кондиционер Gree Pular 12');
  one('Кондиционер Gree BORA 12 INVERTER', 'Gree Bora 12 инверторный кондиционер');
  one('Кондиционер Gree BORA 12 INVERTER', 'Кондиционер Gree Bora 12 Inv.');
  apart('Кондиционер Shivaki Elegand 12KBTU', 'Кондиционер Shivaki Breeze 12KBTU');
  apart('Кондиционер Artel Art-12HDG', 'Кондиционер Artel Iceberg 12HDG');
  apart('Микроволновая печь Artel MWD 0323', 'Микроволновая печь Artel Mwd 0323 gril');
  apart('Газовая плита Vesta AK-10 GP', 'Газовая плита Vesta Ak 10 Gp с электроподжигом');
  apart('Televizor Immer PREMIUM 55', 'Televizor Immer Premium QLED 55');
  const ac = group('Кондиционер Gree BORA 12 INVERTER (Wi-Fi)', 'Кондиционер Gree BORA 12');
  assert(ac.every((g) => g.key !== 'm:gree|bora12' && !g.aliases.includes('m:gree|bora12')), 'aralash eski kalit o‘qilmaydi');
  assert.strictEqual(modelStoreKey('Кондиционер LG B12TS Inverter'), 'm:lg|b12ts');
  assert(!pageIsAbout('<h1>Кондиционер Gree BORA 12 INVERTER</h1>', 'Кондиционер Gree BORA 12'));
  assert.strictEqual(group('Changyutgich Artel VCC 0120', 'Changyutgich Artel Vcc 0120 Inverter').length, 2);
  assert.strictEqual(group('Кондиционер Gree LOMO 18', 'Gree Lomo 18 инверторный кондиционер').length, 2);
  assert.notStrictEqual(modelStoreKey('Вытяжка Artel 0120'), modelStoreKey('Пылесос Artel 0120'));
  assert(sameName('Кондиционер Artel Marvarid 12000 BTU Cтандартный', 'Konditsioner Artel Marvarid 12000 BTU Standart'));
  assert(pageIsAbout('<h1>Кондиционер Artel Marvarid 12000 BTU Cтандартный</h1>', 'Konditsioner Artel Marvarid 12000 BTU Standart'));
  assert(!pageIsAbout('<h1>Кондиционер Artel Marvarid 12000 BTU Inverter</h1>', 'Konditsioner Artel Marvarid 12000 BTU Standart'));
});

test('parametrlar: bitta modelning hamma taklifi bir xil qatorlarni ko‘rsatadi, eski kam qatorli yozuv to‘sib qo‘ymaydi', async () => {
  const { getProductSpecs, getKnownSpecs, modelStoreKey } = lib('product-specs');
  const titles = ['Кондиционер Hofmann Zenit 3D Inverter 12', 'Hofmann Zenit 3D Inverter 12 konditsioneri', 'Konditsioner Hofmann Zenit 3D Inverter 12, white'];
  assert.strictEqual(new Set(titles.map(modelStoreKey)).size, 1);
  const rows = [['Sovutish quvvati (BTU)', '12 000'], ['Xona maydoni', '35 m²'], ['Inverter', 'Bor'], ['Energiya sinfi', 'A++'], ['Shovqin darajasi', '40 dB'], ['Sovutish moddasi', 'R32'], ['Ish rejimlari', 'Sovutish, Isitish'], ['Konditsioner turi', 'Devoriy split-tizim'], ['Quvvat', '1100 Vt'], ['Filtr', 'Bor']].map(([label, value]) => ({ label, value }));
  const mem = globalThis.__product_specs__;
  const put = (key, specs) => mem.set(key, { at: Date.now(), status: 'full', data: { brand: 'Hofmann', model: '', specs, sources: [{ url: 'https://olcha.uz/ru/product/view/x-1', official: false }], source: '', sourceIsOfficial: false, complete: true } });
  put(modelStoreKey(titles[0]), rows);
  // Birinchi e'lonning eski yozuvi: 8 qator, konditsioner turi xato
  put('kondisioner hofmann zenit 3d inverter 12', [...rows.slice(0, 6), { label: 'Konditsioner turi', value: 'Kanalli' }, { label: 'Kafolat', value: '3 yil' }]);
  const seen = [];
  for (const t of titles) { const r = await getProductSpecs(t, '', 'ac', false); assert(!r.pending && r.data.complete); seen.push(r.data.specs.map((x) => `${x.label}=${x.value}`)); }
  for (const s of seen) for (const r of rows) assert(s.includes(`${r.label}=${r.value}`), `${r.label} yo‘q`);
  assert(!seen.flat().includes('Konditsioner turi=Kanalli') && seen[0].includes('Kafolat=3 yil'));
  const known = await getKnownSpecs(titles.map((title) => ({ title, url: '' })));
  for (const t of titles) for (const r of rows) assert(known[t].some((x) => x.label === r.label && x.value === r.value));
  mem.clear();
});

test('parametrlar: rasmiy sahifadagi qiymat model yozuvidan ustun, hamma taklifga tarqaladi', async () => {
  const { getProductSpecs, joinRecords, recordOfGroup } = lib('product-specs');
  const R = (o) => Object.entries(o).map(([label, value]) => ({ label, value }));
  const shop = [{ url: 'https://olcha.uz/ru/product/view/x-1', official: false }];
  const maker = [{ url: 'https://artelelectronics.com/uz/x', official: true }];
  // Artel Everest 24: rasmiy sahifa e'lonning o'z yozuvida, do'konniki model yozuvida
  const model = { rows: R({ 'Elektr sarfi (sovutish)': '1080 Vt', 'Xona maydoni': '70 m²', 'Kafolat': '3 yil' }), sources: shop };
  const own = { rows: R({ 'Elektr sarfi (sovutish)': '2100 Vt', 'Xona maydoni': '60 m²', 'Sovutish moddasi': 'R410A' }), sources: maker };
  const title = 'Ustunli konditsioner Artel Everest 24 Inverter';
  const get = (rows) => Object.fromEntries(rows.map((r) => [r.label, r.value]));
  const a = joinRecords(title, [], [model, own]);
  assert.deepStrictEqual(get(a.rows), { 'Elektr sarfi (sovutish)': '2100 Vt', 'Xona maydoni': '60 m²', 'Sovutish moddasi': 'R410A', 'Kafolat': '3 yil' });
  assert(a.sources[0].official && a.sources.length === 2);
  // Qayta birlashtirish hech narsani o'zgartirmaydi
  assert.deepStrictEqual(joinRecords(title, [], [a, own]).rows, a.rows);
  assert.strictEqual(get(joinRecords(title, R({ 'Xona maydoni': '65 m²' }), [model, own]).rows)['Xona maydoni'], '65 m²', 'qo‘lda to‘ldirilgani hammasidan ustun');
  // To'ldirishda: rasmiy yozuv boshqa kalitda bo'lsa ham model yozuviga o'tadi
  const g = { key: 'm:artel|x1', title: 'Konditsioner Artel X1', type: 'ac', offers: 2, urls: [], also: [], aliases: ['konditsioner artel x1'] };
  const at = { 'm:artel|x1': model, 'konditsioner artel x1': own };
  assert.strictEqual(get(recordOfGroup(g, (k) => at[k] || { rows: [], sources: [] }).rows)['Xona maydoni'], '60 m²');
  // Kartochkada ham
  const mem = globalThis.__product_specs__; const { modelStoreKey } = lib('product-specs');
  const card = 'Muzlatgich Samsung RT99ZZZZ11';
  const put = (key, r) => mem.set(key, { at: Date.now(), status: 'full', data: { brand: '', model: '', specs: r.rows, sources: r.sources, source: '', sourceIsOfficial: false, complete: true } });
  put(modelStoreKey(card), { rows: R({ 'Balandligi': '150 sm', 'Kafolat': '1 yil', 'Rangi': 'Oq', 'Shovqin darajasi': '45 dB' }), sources: shop });
  put('muzlatgich samsung rt99zzzz11', { rows: R({ 'Balandligi': '171 sm', 'Shovqin darajasi': '37 dB', 'Kafolat': '3 yil', 'Kompressor turi': 'Inverter' }), sources: maker });
  const seen = get((await getProductSpecs(card, '', 'fridge', false)).data.specs);
  assert(seen['Shovqin darajasi'] === '37 dB' && seen['Kafolat'] === '3 yil', JSON.stringify(seen));
  mem.clear();
});

test('parametrlar: muzlatgich hajmlari bitta manbadan to‘plam bo‘lib olinadi', () => {
  const { joinRecords, volumesFit } = lib('product-specs');
  const R = (o) => Object.entries(o).map(([label, value]) => ({ label, value }));
  const get = (rows) => Object.fromEntries(rows.map((r) => [r.label, r.value]));
  const shop = [{ url: 'https://olcha.uz/ru/product/view/x-1', official: false }];
  const V = (total, cold, ice) => R({ 'Umumiy hajm': `${total} litr`, ...(cold ? { 'Sovutish kamerasi hajmi': `${cold} litr` } : {}), ...(ice ? { 'Muzlatish kamerasi hajmi': `${ice} litr` } : {}) });
  assert.deepStrictEqual([volumesFit(V(333, 253, 79)), volumesFit(V(333, 72)), volumesFit(V(264, 205, 170)), volumesFit(V(333))], [true, false, false, null]);
  // Samsung RT32FAJBDWW: sovutish kamerasi o'rnida muzlatkichniki
  const rt = get(joinRecords('Muzlatgich Samsung RT32FAJBDWW', [], [{ rows: V(322, 72), sources: shop }, { rows: V(333, 253, 79), sources: shop }]).rows);
  assert.deepStrictEqual(rt, get(V(333, 253, 79)));
  // Ferre UCR-345: 205 + 170 umumiy 264 litrga sig'maydi
  const ucr = [{ rows: [...V(264, 205, 170), { label: 'Kafolat', value: '3 yil' }], sources: shop }, { rows: V(264, 189, 75), sources: shop }];
  assert.deepStrictEqual(get(joinRecords('Muzlatgich Ferre UCR-345', [], ucr).rows), { ...get(V(264, 189, 75)), Kafolat: '3 yil' });
  assert.deepStrictEqual(get(joinRecords('Muzlatgich Ferre UCR-345', [], ucr.slice(0, 1)).rows), { 'Umumiy hajm': '264 litr', Kafolat: '3 yil' }, 'boshqa manba bo‘lmasa, xato kameralar ko‘rsatilmaydi');
  // Foydali hajm bor yozuvga umumiy hajm qo'shiladi
  assert.strictEqual(get(joinRecords('Muzlatgich X', R({ 'Foydali hajm': '310 litr' }), [{ rows: V(330), sources: shop }]).rows)['Umumiy hajm'], '330 litr');
});

test('parametrlar: aralash yozuvda faqat rasmiy sahifadan olingan qator ustun turadi', () => {
  const { joinRecords, cleanRows } = lib('product-specs');
  const R = (o) => Object.entries(o).map(([label, value]) => ({ label, value }));
  const get = (rows) => Object.fromEntries(rows.map((r) => [r.label, r.value]));
  const shop = [{ url: 'https://olcha.uz/ru/product/view/x-1', official: false }]; const maker = [{ url: 'https://artelelectronics.com/uz/x', official: true }];
  const mixed = joinRecords('Changyutgich Artel X1', [], [{ rows: R({ 'Kafolat': '1 yil', 'Quvvat': '900 Vt' }), sources: shop }, { rows: R({ 'Quvvat': '1200 Vt' }), sources: maker }]);
  assert.deepStrictEqual(mixed.rows, [{ label: 'Quvvat', value: '1200 Vt', official: true }, { label: 'Kafolat', value: '1 yil' }]);
  // Bazaga yozilib, qayta o'qilganda ham belgi saqlanadi
  const again = { rows: cleanRows(JSON.parse(JSON.stringify(mixed.rows))), sources: mixed.sources };
  assert.deepStrictEqual(again.rows, mixed.rows);
  // Do'kon qatori "1 yil" endi rasmiy hisoblanmaydi, "1200 Vt" esa ustun qoladi
  const next = joinRecords('Changyutgich Artel X1', [], [{ rows: R({ 'Kafolat': '3 yil', 'Quvvat': '1000 Vt' }), sources: shop }, again]);
  assert.deepStrictEqual(get(next.rows), { 'Quvvat': '1200 Vt', 'Kafolat': '3 yil' });
  assert.deepStrictEqual(joinRecords('Changyutgich Artel X1', [], [next, again]).rows, next.rows);
});

test('parametrlar: kameralar umumiy hajmga to‘g‘ri kelsa, boshqa yozuvdan ham olinadi; zid va begona qatorlar tashlanadi', () => {
  const { joinRecords, agreesWithTitle, recordOfGroup } = lib('product-specs');
  const R = (o) => Object.entries(o).map(([label, value]) => ({ label, value }));
  const get = (rows) => Object.fromEntries(rows.map((r) => [r.label, r.value]));
  const S = [{ url: 'https://olcha.uz/ru/product/view/x-1', official: false }];
  const join = (a, b) => get(joinRecords('Muzlatgich Premier PRM-211TFDF-DI', [], [{ rows: R(a), sources: S }, { rows: R(b), sources: S }]).rows);
  const chambers = { 'Sovutish kamerasi hajmi': '170 litr', 'Muzlatish kamerasi hajmi': '41 litr' };
  assert.deepStrictEqual(join({ 'Umumiy hajm': '211 litr' }, chambers), { 'Umumiy hajm': '211 litr', ...chambers });
  assert.deepStrictEqual(join({ 'Umumiy hajm': '300 litr' }, chambers), { 'Umumiy hajm': '300 litr' });
  assert.deepStrictEqual(join({ 'Muzdan tushirish tizimi': 'Tomchili' }, { 'Qo‘shimcha funksiyalar': 'No Frost, LED yoritish' }), { 'Muzdan tushirish tizimi': 'Tomchili', 'Qo‘shimcha funksiyalar': 'LED yoritish' });
  const lg = R({ 'Texnologiyalar': 'InstaView Door-in-Door', 'Sovutish turi': 'DoorCooling+', 'Shovqin darajasi': '39 dB' });
  assert.strictEqual(agreesWithTitle('Muzlatgich Samsung RB31FERNDWW', 'fridge', lg).length, 1);
  assert.strictEqual(agreesWithTitle('Muzlatgich LG GC-X22', 'fridge', lg).length, 3);
  // Panasonic 24: "8600 Vt" — berilayotgan issiq
  assert.deepStrictEqual(get(agreesWithTitle('Konditsioner Panasonic CS/CU-E24RKDW', 'ac', R({ 'Elektr sarfi (isitish)': '8600 Vt' }))), { 'Isitish quvvati': '8600 Vt' });
  // Qo'lda to'ldirilganida inverter ekani tasdiqlangan model: do'kondagi "Inverter: Bor" begona emas
  const g = { key: 'm:hofmann|12 3d compact hofmann', title: 'Konditsioner Hofmann Compact 3D-12 (WIFI)', type: 'ac', offers: 1, urls: [], also: [], aliases: [] };
  assert.strictEqual(recordOfGroup(g, () => ({ rows: R({ 'Inverter': 'Bor', 'Kafolat': '3 yil' }), sources: S })).rows.length, 2);
});

test('parametrlar: qo‘lda to‘ldirilgan model rangi boshqacha yozilsa ham topiladi; nomdagi kg/min unumdorlik', () => {
  const { seedRows, modelStoreKey, groupModels } = lib('product-specs');
  const { factsFromTitle } = lib('title-facts');
  const n = (t) => seedRows(modelStoreKey(t).slice(2)).find((r) => r.label === 'Og‘irligi')?.value;
  assert.strictEqual(n('Кухонная вытяжка Artel ART-0760 Prima Lux beige'), '9.5 kg');
  assert.strictEqual(n('Кухонная вытяжка Artel ART-0660 Rainbow (White, Black, Inox)'), '11.7 kg');
  assert.strictEqual(n('Вытяжка Artel Art-0760 Prima ( Черная, Серая)'), undefined, 'Prima va Prima Lux — ikki model');
  const f = factsFromTitle("Go'sht maydalagich BQ MG1002, 1.6 kg/min, quvvat 1400 Vt").map((r) => `${r.label}=${r.value}`);
  assert(f.includes('Unumdorligi=1.6 kg/daq') && !f.some((x) => x.startsWith('Sig‘imi')), f.join(' | '));
  assert(factsFromTitle('Kir yuvish mashinasi Artel 7 kg').some((r) => r.value === '7 kg'));
  assert.strictEqual(groupModels([{ category_key: 'hair', title: 'Мышь беспроводная Defender MM-275', url: 'https://glotr.uz/a-p-1/' }]).length, 0);
});

test('parametrlar: BTU sarf emas, robotning 2500 Vt i quvvat emas, R400a degan modda yo‘q', () => {
  const { agreesWithTitle, cleanRows } = lib('product-specs');
  const use = agreesWithTitle('Konditsioner Midea All Easy Pro Inverter 24', 'ac', [{ label: 'Elektr sarfi (sovutish)', value: '24000/12000' }, { label: 'Elektr sarfi (isitish)', value: '2100 Vt' }]);
  assert.deepStrictEqual(use.map((r) => r.label), ['Elektr sarfi (isitish)']);
  const robot = (v) => agreesWithTitle('Robot changyutgich Xiaomi X20 Pro', 'robot_vacuum', [{ label: 'Quvvat', value: v }]).length;
  assert.deepStrictEqual([robot('55 Vt'), robot('2500 Vt')], [1, 0]);
  const gas = (v) => cleanRows([{ label: 'Sovutish moddasi', value: v }]).length;
  assert.deepStrictEqual(['R410A', 'R-32', 'R600a', 'R134a', 'R400a'].map(gas), [1, 1, 1, 1, 0]);
});

test('parametrlar: mahsulot nomi yozilgan e’lon matni parametr emas', () => {
  const clean = (rows) => lib('product-specs').cleanRows(rows.map(([label, value]) => ({ label, value }))).map((r) => `${r.label}=${r.value}`);
  assert.deepStrictEqual(clean([['Кондиционер Hofmann Compact 3D Inverter 12', 'Technohouse'], ['Kondisioner Hofmann 12 invertor', 'Technohouse'], ['Кондиционер Хофман', '12 инвертор в Ташкенте']]), []);
  assert.strictEqual(clean([['Konditsioner turi', 'Devoriy split-tizim'], ['Brend', 'Hofmann'], ['Kompressor brendi', 'GMCC']]).length, 3);
});

test('parametrlar: oddiy va maksimal quvvat ikki qator; kompressor brendi va nomdagi kafolat saqlanadi', () => {
  const clean = (rows) => lib('product-specs').cleanRows(rows.map(([label, value]) => ({ label, value }))).map((r) => `${r.label}=${r.value}`);
  const two = ['Quvvat=1200 Vt', 'Maksimal quvvat=2000 Vt'];
  assert.deepStrictEqual(clean([['Quvvat', '1200 Vt'], ['Maksimal quvvat', '2000 Вт']]), two);
  assert.deepStrictEqual(clean([['Потребляемая мощность', '1200 Вт'], ['Максимальная потребляемая мощность', '2000 Вт']]), two);
  assert.deepStrictEqual(clean([['Quvvat', '1200 Vt'], ['Maksimal quvvat', '2000 W']]).length, 2);
  assert.deepStrictEqual(clean([['Мощность', '1200 Вт'], ['Мощность', '2000 Вт']]), []);
  assert.deepStrictEqual(clean([['Максимальная мощность', '2000 Вт']]), ['Maksimal quvvat=2000 Vt']);
  assert.deepStrictEqual(clean([['Quvvat', '1200 Vt'], ['Максимальная мощность', '750 Вт']]), ['Quvvat=1200 Vt']);
  assert.deepStrictEqual(clean([['Компрессор', 'Embraco Toshiba GMCC'], ['3 года гарантии', 'Bor']]), ['Kompressor brendi=Embraco Toshiba GMCC', 'Kafolat=3 yil']);
  assert.strictEqual(clean([['Дополнительные характеристики', '7000 Pa'], ['Qo‘shimcha funksiyalar', '3 ta rejim']]).length, 1);
  assert.deepStrictEqual(clean([['Энергоэффективность', '0.85']]), []);
});

test('parametrlar: konditsionerda "12 BTU" — 12 000 BTU', () => {
  const clean = (label, value) => lib('product-specs').cleanRows([{ label, value }]).map((r) => `${r.label}=${r.value}`);
  const all = [['BTE/BTU', '12'], ['Sovutish quvvati (BTU)', '12 BTU'], ['Quvvat', '12 BTU'], ['Мощность охлаждения', '12 BTU'], ['Sovutish quvvati (BTU)', '12 000']];
  for (const [l, v] of all) assert.deepStrictEqual(clean(l, v), ['Sovutish quvvati (BTU)=12 000'], `${l}=${v}`);
  assert.deepStrictEqual(clean('Moschnost', '9 BTU'), ['Sovutish quvvati (BTU)=9 000']);
  assert.deepStrictEqual(clean('Sovutish quvvati (BTU)', '18 000 BTU').length, 1);
});

test('parametrlar: nomida inverter yo‘q konditsionerga inverter sahifasining ma’lumoti o‘tmaydi', () => {
  const { groupModels, rowsOfGroup } = lib('product-specs');
  const group = (...t) => groupModels(t.map((title, i) => ({ category_key: null, title, url: `https://texnomart.uz/product/detail/${i}/` })));
  const [plain] = group('Konditsioner Gree Bora 12 white', 'Кондиционер Gree Bora 12');
  assert.strictEqual(plain.key, 'm:gree|12 bora gree');
  const row = (label, value) => ({ label, value });
  const db = { 'konditsioner gree bora 12 white': [row('Dvigatel turi', 'Inverter'), row('Komppressor', 'Inverter'), row('Quvvat', '1200 Vt')], 'kondisioner gree bora 12': [row('Kompressor turi', 'Standart'), row('Sovutish moddasi', 'R410A')] };
  assert.deepStrictEqual(rowsOfGroup(plain, (k) => db[k] || []).map((r) => r.value), ['Standart', 'R410A']);
  assert.deepStrictEqual(rowsOfGroup(plain, (k) => (k === plain.key ? [row('Inverter', 'Bor')] : [])), []);
  const [inv] = group('Кондиционер Gree Bora 12 Inverter');
  assert.strictEqual(rowsOfGroup(inv, (k) => (k === inv.key ? [row('Inverter', 'Bor')] : [])).length, 1);
  const [full] = group('Кондиционер LG B12TS');
  assert.strictEqual(rowsOfGroup(full, (k) => (k === full.key ? [row('Inverter', 'Bor')] : [])).length, 1);
});

test('parametrlar: "Sovutish rejimidagi quvvati" 1,8 kVt dan boshlab — sovutish quvvati, kami — elektr sarfi', () => {
  const clean = (label, value) => lib('product-specs').cleanRows([{ label, value }]).map((r) => `${r.label}=${r.value}`)[0];
  assert.strictEqual(clean('Sovutish rejimidagi quvvati', '3520 W'), 'Sovutish quvvati=3520 W');
  assert.strictEqual(clean('Sovutish rejimidagi quvvati', '3.52 kVt'), 'Sovutish quvvati=3.52 kVt');
  assert.strictEqual(clean('Sovutish rejimidagi quvvati', '1040 W'), 'Elektr sarfi (sovutish)=1040 W');
  assert.strictEqual(clean('Isitish rejimidagi quvvati', '3 800 Vt'), 'Isitish quvvati=3 800 Vt');
  assert.strictEqual(clean('БТЕ/BTU', '12'), 'Sovutish quvvati (BTU)=12 000');
  assert.strictEqual(clean('БТЕ/BTU', '24'), 'Sovutish quvvati (BTU)=24 000');
});

test('parametrlar: konditsioner nomiga zid qatorlar tashlanadi, BTU nomi ostidagi vatt va elektr sarfi juftligi to‘g‘ri nomlanadi', () => {
  const { agreesWithTitle, titleBtu, cleanRows, modelStoreKey } = lib('product-specs');
  const r = (label, value) => ({ label, value });
  const left = (t, ...rows) => agreesWithTitle(t, 'ac', rows).map((x) => `${x.label}=${x.value}`);
  assert.deepStrictEqual(left('Кондиционер Artel SIB1W12BE Inverter', r('Inverter', 'Yo‘q'), r('Sovutish quvvati (BTU)', '12 000')), ['Sovutish quvvati (BTU)=12 000']);
  assert.deepStrictEqual(left('Кондиционер Midea ALBA PRO 18LV', r('Sovutish quvvati (BTU)', '24 000'), r('Inverter', 'Yo‘q')), ['Inverter=Yo‘q']);
  assert.deepStrictEqual(left('Кондиционер LG 09 AC09BK', r('Sovutish quvvati (BTU)', '24 000'), r('Sovutish quvvati', '2.6 kVt')), ['Sovutish quvvati=2.6 kVt']);
  for (const [t, n] of [['LG PROCOOL 18.000 Inverter', 18], ['Premier PRMFR-12', 12], ['Pular Inverter R32 12', 12], ['Artel Marvarid 12000 BTU Standart', 12], ['Samsung AR09TXHQASINUA', 9], ['Shivaki 9/12', null], ['Shivaki 9BTU 12BTU', null], ['Кондиционер 7TECH 7AC4G12WS2', 12], ['Haier AS35S2SF1FA', null]]) assert.strictEqual(titleBtu(t), n, t);
  const clean = (...rows) => cleanRows(rows.map(([l, v]) => r(l, v))).map((x) => `${x.label}=${x.value}`);
  assert.deepStrictEqual(clean(['Sovutish rejimidagi quvvati', '900 W'], ['Isitish rejimidagi quvvati', '1950 Vt']), ['Elektr sarfi (sovutish)=900 W', 'Elektr sarfi (isitish)=1950 Vt']);
  assert.deepStrictEqual(clean(['Sovitish rejimida quvvati', '1040 W']), ['Elektr sarfi (sovutish)=1040 W']);
  assert.deepStrictEqual(clean(['Sovutish quvvati (BTU)', '3510']), ['Sovutish quvvati=3510 Vt']);
  assert.deepStrictEqual(clean(['Sovutish quvvati (BTU)', '12000']), ['Sovutish quvvati (BTU)=12 000']);
  assert.deepStrictEqual(clean(['Maksimal quvvat', '700 V'], ['Kuchlanish', '380 V']), ['Maksimal quvvat=700 Vt', 'Kuchlanish=380 V']);
  // Nom ikki marta: juftlik qoidasi ishlamaydi, har son o'zicha baholanadi (Olcha, LG B12TS)
  assert.deepStrictEqual(clean(['Isitish rejimidagi quvvati', '975 Vt'], ['Sovutish rejimidagi quvvati', '3520 W'], ['Isitish rejimidagi quvvati', '3520 W']), ['Elektr sarfi (isitish)=975 Vt', 'Sovutish quvvati=3520 W', 'Isitish quvvati=3520 W']);
  const both = (t, ...rows) => agreesWithTitle(t, 'ac', cleanRows(rows.map(([l, v]) => r(l, v)))).map((x) => `${x.label}=${x.value}`);
  assert.deepStrictEqual(both('Кондиционер Artel Marvarid Inverter 12', ['Sovutish quvvati (BTU)', '2 000-12 800']), ['Sovutish quvvati (BTU)=2 000-12 800']);
  assert.deepStrictEqual(both('Кондиционер Avalon ART-09 FG', ['Sovutish quvvati', '8900 БТЕ/ч']), ['Sovutish quvvati (BTU)=8 900']);
  assert.deepStrictEqual(both('Кондиционер Artel SID3AW12HE', ['Sovutish quvvati, BTU/soat', '3510'], ['Isitish quvvati, BTU/soat', '3540']), ['Sovutish quvvati=3510 Vt', 'Isitish quvvati=3540 Vt']);
  // Nomga zid son to'g'risini o'chirmaydi; sarf va quvvat nomdagi BTU bo'yicha ajratiladi
  const page = (t, ...rows) => agreesWithTitle(t, 'ac', cleanRows(rows.map(([l, v]) => r(l, v)), t, 'ac')).map((x) => `${x.label}=${x.value}`);
  assert.deepStrictEqual(page('Кондиционер Samsung 18K Geo', ['Sovutish quvvati (BTU)', '12000'], ['Мощность охлаждения (BTU)', '18000']), ['Sovutish quvvati (BTU)=18 000']);
  assert.deepStrictEqual(page('Кондиционер Samsung 18K Geo', ['Elektr sarfi (sovutish)', '5 kVt'], ['Sovutish quvvati', '5 kVt']), ['Sovutish quvvati=5 kVt']);
  assert.deepStrictEqual(page('Кондиционер Gree T-FRESH 24', ['Elektr sarfi (sovutish)', '7050 Vt'], ['Elektr sarfi (isitish)', '7800 Vt']), ['Sovutish quvvati=7050 Vt', 'Isitish quvvati=7800 Vt']);
  assert.deepStrictEqual(page('Кондиционер Gree', ['Elektr sarfi (isitish)', '1950 Vt'], ['Isitish quvvati', '1950 Vt']), ['Elektr sarfi (isitish)=1950 Vt']);
  assert.deepStrictEqual(page('Кондиционер Gree 24', ['Elektr sarfi (sovutish)', '2100 Vt'], ['Sovutish quvvati', '2100 Vt']), ['Elektr sarfi (sovutish)=2100 Vt']);
  assert.deepStrictEqual(page('Кондиционер Midea All Easy Pro 18', ['Elektr sarfi (sovutish)', '18000 BTU']), ['Sovutish quvvati (BTU)=18 000']);
  assert.deepStrictEqual(page('Кондиционер Artel Everest 24', ['Sovutish qobiliyati', '22 200 BTU'], ['Sovutish quvvati', '6.5 kVt'], ['Sovutish quvvati (BTU)', '22200']), ['Sovutish quvvati (BTU)=22 200', 'Sovutish quvvati=6.5 kVt']);
  // Don idishi — chang idishi emas (kofemashina)
  assert.deepStrictEqual(clean(['Емкость контейнера для зерен', '250 г'], ['Объем контейнера для отходов кофе', '10 порций'], ['Объем контейнера для пыли', '2 л']).slice(0, 1), ['Don idishi sig‘imi=250 g']);
  assert.deepStrictEqual(clean(['So‘rish quvvati', '28 V'], ['So‘rish quvvati', '350 V']), ['So‘rish quvvati=350 Vt']);
  assert.deepStrictEqual(both('Кондиционер Midea White 18', ['Sovutish qobiliyati', '12000 BTU'], ['Охлаждающая способность', '12000 BTU']), []);
  assert.deepStrictEqual(both('Кондиционер Sensei 18BE', ['Isitish quvvati', '19300 Vt']), ['Isitish quvvati (BTU)=19 300']);
  assert.deepStrictEqual(both('Кондиционер Shivaki Elegant 18000', ['Isitish quvvati (BTU)', '12 000'], ['Xona maydoni', '28 m²'], ['Shovqin darajasi', '40 dB']), ['Shovqin darajasi=40 dB']);
  assert(!/r3212/.test(modelStoreKey('Кондиционер Gree Pular Inverter R32 12')));
  // Juftlikning ikkinchisi aniq sarf bo'lsa, 9 lik modelning 1950 Vt i ham sarf; saqlangan yozuv ham sarlavhasi bilan tozalanadi
  const alba = 'Кондиционер Midea Alba PRO AI Inverter White 9';
  const { storedRows } = lib('product-specs');
  const kept = (title, ...rows) => agreesWithTitle(title, 'ac', storedRows({ title, sources: [], specs: rows.map(([l, v]) => r(l, v)) })).map((x) => `${x.label}=${x.value}`);
  assert.deepStrictEqual(page(alba, ['Sovutish rejimidagi quvvati', '900 W'], ['Isitish rejimidagi quvvati', '1950 Vt']), ['Elektr sarfi (sovutish)=900 W', 'Elektr sarfi (isitish)=1950 Vt']);
  assert.deepStrictEqual(kept(alba, ['Elektr sarfi (sovutish)', '900 W'], ['Elektr sarfi (isitish)', '1950 Vt'], ['Isitish quvvati', '1950 Vt'], ['Sovutish qobiliyati', '12000 BTU'], ['Sovutish quvvati (BTU)', '9 000']), ['Elektr sarfi (sovutish)=900 W', 'Elektr sarfi (isitish)=1950 Vt', 'Sovutish quvvati (BTU)=9 000']);
  assert.deepStrictEqual(kept('Кондиционер Samsung 18K Geo', ['Охлаждающая способность (BTU/ч)', '12000'], ['Sovutish quvvati (BTU)', '18 000']), ['Sovutish quvvati (BTU)=18 000']);
});

test('konditsioner: BTU bilan kVt zid bo‘lsa nomdagi quvvatga mosi qoladi, nom aytmasa ikkalasi ham yashiriladi; tire minus emas; "Производительность, BTU: 12" — 12 000', () => {
  const { cleanRows, agreesWithTitle, mergeSpecs } = lib('product-specs');
  const { normalizeSpec } = lib('spec-names');
  const r = (label, value) => ({ label, value });
  const show = (rows) => rows.map((x) => `${x.label}=${x.value}`);
  const good0 = () => r('Sovutish quvvati (BTU)', '12 000');
  const btu = r('Sovutish quvvati (BTU)', '60 000');
  const [cold, warm] = [r('Sovutish quvvati', '2.45 kVt'), r('Isitish quvvati', '2.54 kVt')];
  assert.deepStrictEqual(show(cleanRows([btu, cold, warm])), []);
  assert.deepStrictEqual(show(agreesWithTitle('Кондиционер AUX ASF-H22A4/Y3R1', 'ac', [cold, btu, warm])), []);
  // Nomdagi son hal qiladi
  const kw = (v) => r('Sovutish quvvati', v);
  const says = (v) => r('Sovutish quvvati (BTU)', v);
  assert.deepStrictEqual(show(agreesWithTitle('Колонный кондиционер Midea FST/MFA 96 000 BTU', 'ac', [btu, kw('28 kVt')])), ['Sovutish quvvati=28 kVt']);
  assert.deepStrictEqual(show(agreesWithTitle('Кондиционер Beko BBVCM 180/BBVCM 181 Inverter', 'ac', [says('12 000'), kw('5.1 kVt')])), ['Sovutish quvvati=5.1 kVt']);
  assert.deepStrictEqual(show(agreesWithTitle('Кондиционер Gree Iceberg 24 Inverter', 'ac', [says('18 000')])), []);
  assert.deepStrictEqual(show(agreesWithTitle('Кондиционер Gree Iceberg 24 Inverter', 'ac', [says('24 000'), kw('7 kVt')])), ['Sovutish quvvati (BTU)=24 000', 'Sovutish quvvati=7 kVt']);
  // Sovutish quvvati hech qayerda yozilmagan: nomdagi o'lcham, manbasi aytilib
  const { withNominalBtu } = lib('product-specs');
  assert.deepStrictEqual(show(withNominalBtu('Кондиционер Gree Iceberg 24 Inverter', 'ac', [])), ['Sovutish quvvati (BTU)=24 000 (nomi bo‘yicha)']);
  assert.deepStrictEqual(show(withNominalBtu('Кондиционер Gree Iceberg 24 Inverter', 'ac', [kw('7 kVt')])), ['Sovutish quvvati=7 kVt']);
  assert.deepStrictEqual(withNominalBtu('Кондиционер Artel Grand Hyper Inverter 9/12/18', 'ac', []), []);
  assert.deepStrictEqual(withNominalBtu('Смартфон Samsung A12', 'phone', []), []);
  // Vatt aslida elektr sarfi bo'lsa, BTU qoladi
  assert.deepStrictEqual(show(cleanRows([good0(), kw('1100 Vt')])), ['Sovutish quvvati (BTU)=12 000']);
  assert.strictEqual(normalizeSpec('Охлаждающая способность (BTU/ч)', '09 000').value, '9 000');
  assert.deepStrictEqual(normalizeSpec('Производительность, BTU', '09'), { label: 'Sovutish quvvati (BTU)', value: '9 000' });
  assert.strictEqual(normalizeSpec('Охлаждающая способность (BTU/ч)', '18428(4430-19790)/19110(4780-20480)').value, '18 428 (4 430-19 790)');
  assert.strictEqual(normalizeSpec('Охлаждающая способность (BTU/ч)', '13000 (683 ~ 14300)/15700').value, '13 000 (683 ~ 14 300)');
  assert.deepStrictEqual(normalizeSpec('Мощность', '09 BTU'), { label: 'Sovutish quvvati (BTU)', value: '9 000' });
  const good = [r('Sovutish quvvati (BTU)', '12 000'), r('Sovutish quvvati', '3510 Vt'), r('Isitish quvvati', '5.4 kVt'), r('Elektr sarfi (sovutish)', '1090 Vt')];
  assert.strictEqual(cleanRows(good).length, 4);
  assert.strictEqual(cleanRows([good[0], r('Sovutish quvvati', '0.9-3.8 kVt')]).length, 2);
  // Ishonchliroq manbaning kVt qiymati do'konning BTU sonidan ustun
  assert.deepStrictEqual(show(mergeSpecs([r('Sovutish quvvati', '3.5 kVt')], [btu], false)), ['Sovutish quvvati=3.5 kVt']);
  assert.deepStrictEqual(show(mergeSpecs([good[0]], [r('Sovutish quvvati', '7 kVt')], false)), ['Sovutish quvvati (BTU)=12 000']);
  assert.strictEqual(normalizeSpec('Потребляемая мощность (обогрев)', '-760 Вт').value, '760 Vt');
  assert.strictEqual(normalizeSpec('Вес', '– 9,5 кг').value, '9,5 kg');
  assert.strictEqual(normalizeSpec('Минимальная температура', '-18 °C').value.replace(/\s/g, ''), '-18°C');
  assert.strictEqual(normalizeSpec('Температура', '-18').value, '-18');
  assert.strictEqual(normalizeSpec('Мощность обогрева', 'Вт - 1410').value, '1410 Vt');
  assert.strictEqual(normalizeSpec('Площадь помещения', 'От 27 до 38 кв/м').value, '27-38 m²');
  assert.deepStrictEqual(show(agreesWithTitle('Кондиционер Beko BBFEA', 'ac', [good[0], r('Elektr sarfi (sovutish)', '3500 Vt')])), ['Sovutish quvvati (BTU)=12 000', 'Sovutish quvvati=3500 Vt']);
  assert.deepStrictEqual(normalizeSpec('Производительность, BTU', '12'), { label: 'Sovutish quvvati (BTU)', value: '12 000' });
});

test('televizor diagonali indeksdan o‘qiladi, boshqa texnikada va noaniq indeksda yozilmaydi', () => {
  const { factsFromTitle } = lib('title-facts');
  const inch = (t) => factsFromTitle(t).find((x) => x.label === 'Ekran diagonali')?.value ?? null;
  for (const [t, v] of [['Televizor LG 49LK5100 Full HD', '49 dyuym'], ['Televizor SAMSUNG QE77S95DAUXUZ', '77 dyuym'], ['Televizor Sony KD-65XE9305 Smart', '65 dyuym'], ['Телевизор Shivaki US43H3303', '43 dyuym'], ['Televizor TCL 43 Smart TV, 43S65A', '43 dyuym'], ['Televizor Samsung QEQN90DAUXUZ', null], ['Кондиционер LG P12SP 43LK5100', null],
    ['Кондиционер "Beko BBVCM 095/BBVCM 096" Inverter', null], ['Утюг "Shivaki SH-SI 932"', null], ['Televizor Artel A55PUCH010', '55 dyuym'], ['Монитор Samsung 27" IPS', '27 dyuym'], ['Планшет Apple iPad Air 13" 128GB', '13 dyuym'], ['Моноблок HP 24" i5', '24 dyuym'], ['Планшет "Samsung Galaxy Tab X205"', null], ['Телевизор TCL 43V6C', '43 dyuym']]) assert.strictEqual(inch(t), v, t);
  const { agreesWithTitle } = lib('product-specs');
  const left = (t, v) => agreesWithTitle(t, 'tv', [{ label: 'Ekran diagonali', value: v }]).length;
  for (const [t, v, n] of [['Televizor Artel A55PUCH010', '50"', 0], ['Телевизор Shivaki US50H3501', '43', 0], ['Телевизор TCL 55P635', '39"-48"', 0], ['Телевизор Hisense 43M5010UW', '39"-48"', 0], ['Телевизор TCL 55P635', '139 см', 1],
    ['Телевизор TCL 55P635', '55" (139.7 см)', 1], ['Телевизор LG 43UQ80', '42.5"', 1], ['Телевизор Shivaki A9000', '32"', 1]]) assert.strictEqual(left(t, v), n, `${t} ${v}`);
  const { normalizeSpec } = lib('spec-names');
  assert.strictEqual(normalizeSpec('Мощность', '110-240 В').label, 'Kuchlanish');
  assert.strictEqual(normalizeSpec('Мощность', '110 Вт').label, 'Quvvat');
});

test('hajm so‘ralsa: sarlavhada yozilmagan bo‘lsa saqlangan parametr bo‘yicha tanlanadi; TV tumba televizor emas', () => {
  const { litresOf } = lib('product-specs');
  assert.deepStrictEqual([q.litresAsked('muzlatgich 300 litr'), q.litresAsked('холодильник 250 л'), q.litresAsked('televizor lg 55'), q.withoutLitres('muzlatgich 300 litr oq')], [300, 250, null, 'muzlatgich oq']);
  assert.strictEqual(litresOf([{ label: 'Foydali hajm', value: '290 l' }, { label: 'Umumiy hajm', value: '310 l' }]), 310);
  const intent = q.ruleIntent('muzlatgich 300 litr');
  const list = ['Холодильник Artel HD 395 FWEN', 'Холодильник Beko RCSK 250', 'Холодильник LG GC-B247', 'Muzlatgich Samsung RT38, 305 litr', 'Muzlatgich Samsung RT53, 526 litr'].map((t, i) => it(t, 4000000 + i, 'Alif Shop', `https://alifshop.uz/p${i}`, 'alif'));
  const got = q.assessResults(list, intent, 'muzlatgich 300 litr', new Map([[list[0].title, 302], [list[1].title, 200], [list[4].title, 300]])).items.map((x) => x.title);
  assert.deepStrictEqual(got.sort(), [list[0].title, list[3].title].sort());
  assert.notStrictEqual(lib('appliances').classifyTitle('TV tumba AIKO "Doris" 140/55/40').type?.key, 'tv');
});

test('og‘irlikka o‘lchov tartibi yozilmaydi, havo sarfi soatiga', () => {
  const { normalizeSpec } = lib('spec-names');
  assert.strictEqual(normalizeSpec('Вес (ВхШхГ)', '9.72 кг').value, '9.72 kg');
  assert.strictEqual(normalizeSpec('Vazni', '18.5 kg (balandligi × eni × chuqurligi)').value, '18.5 kg');
  assert(/balandligi × eni × chuqurligi/.test(normalizeSpec('Размеры (ВхШхГ)', '850x600x600 мм').value));
  assert.strictEqual(normalizeSpec('Производительность', '800 м³/с').value, '800 m³/soat');
});

test('market.beeline.uz sahifasi o‘qishga ruxsat etilgan do‘konlar qatorida', () => {
  assert(lib('page-text').allowedPageUrl('https://market.beeline.uz/product/1'));
  assert(/50 м²/.test(lib('page-text').htmlToText('<p>Площадь помещения - 50 м&sup2;</p>')));
  assert.strictEqual(lib('page-text').allowedPageUrl('https://market.beeline.uz.evil.com/product/1'), null);
});

test('modellarni guruhlash: bo‘laklab hisoblanganda ham natija bir xil, bir vaqtdagi so‘rovlar bitta hisobni kutadi', async () => {
  const { groupModels, groupModelsInTurns } = lib('product-specs');
  const { sharedResult } = lib('chunked');
  const { performance } = require('perf_hooks');
  const names = ['Пылесос Artel VCC 0120', 'Пылесос Artel Vcc 0120 Sky', 'Кондиционер Gree Bora 12', 'Кондиционер Gree Bora 12 Inverter', 'Водонагреватель Royal RWH 2.0 80L', 'Телевизор Hisense 55E7Q EU', 'Холодильник LG GC-B459SLCL', 'Вытяжка Artel 0120'];
  const offers = Array.from({ length: 6000 }, (_, i) => ({ category_key: null, title: i < 40 ? names[i % 8] : `${names[i % 8]} ${i % 8 === 6 ? `GB${i}` : i}`, url: `https://texnomart.uz/product/detail/${i}/` }));
  let last = performance.now();
  let longest = 0;
  const timer = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 1);
  const inTurns = await groupModelsInTurns(offers);
  clearInterval(timer);
  assert.deepStrictEqual(inTurns, groupModels(offers));
  assert(longest < 200, `boshqa so‘rovlar ${Math.round(longest)} ms kutdi`);
  let runs = 0;
  const shared = sharedResult(async () => { runs++; await new Promise((r) => setTimeout(r, 10)); return runs; }, 1);
  assert.deepStrictEqual(await Promise.all([shared.get(), shared.get()]), [1, 1]);
  await new Promise((r) => setTimeout(r, 5));
  assert.strictEqual(await shared.get(true), 1); // eskirgani darhol, yangisi orqada
  assert.strictEqual(await shared.get(), 2);
});

test('bir vaqtda bir nechta filtr: bazadagi takliflar ham sanaladi, so‘rovdagi shart faqat o‘sha filtrda boshqa qiymat tanlanmaguncha amal qiladi', () => {
  const f = lib('smart-filters');
  const facets = f.facetsFor('tv');
  const brands = require(path.join(out, 'js', 'components', 'product', 'brand.js'));
  const attrs = (title) => ({ ...f.attributesOf({ title, source: '' }, facets), brand: [brands.filterBrand(title)], store: ['x'] });
  const local = [attrs('Samsung UE43T5300AU FHD Smart TV televizori')];
  const all = ['Телевизор Samsung 43" 4K UHD Smart TV', 'Televizor LG 43" 4K UHD Smart TV', 'Televizor LG 55" 4K UHD Smart TV', 'Televizor Artel 43" Full HD LED'].map(attrs);
  const base = { brand: ['Samsung'], size: ['40–43"'] };
  const count = (sel, id, v) => f.facetViews(local, [...facets, { id: 'brand', label: 'Brend' }], sel, { all, base }).find((x) => x.id === id)?.options.find((o) => o.value === v)?.count;
  assert.deepStrictEqual([count({}, 'brand', 'Samsung'), count({}, 'brand', 'LG'), count({}, 'brand', 'Artel')], [2, 1, 1]);
  assert.deepStrictEqual([count({ brand: ['LG', 'Artel'] }, 'res', '4K UHD'), count({ brand: ['LG', 'Artel'] }, 'res', 'Full HD'), count({ brand: ['LG'], res: ['4K UHD'] }, 'size', '55–58"')], [1, 1, 1]);
  assert.deepStrictEqual(['Пылесос Karcher WD 3', 'Blender Moulinex LM15F127', 'Televizor Qandaydir'].map(brands.filterBrand), ['Karcher', 'Moulinex', 'Boshqa']);
  assert.strictEqual(brands.detectBrand('Пылесос Karcher WD 3'), 'Boshqa'); // saqlash kalitlari o'zgarmaydi
});

test('"16:9" ikki nuqtadan bo‘linib qolsa ham bitta qiymat; xaridor sharhi parametr emas', () => {
  const { cleanRows } = lib('product-specs');
  assert.deepStrictEqual(cleanRows([{ label: 'Televizor formati 16', value: '9' }, { label: 'Izoh', value: 'assalamualekum hamaga zor ekan' }, { label: 'Ekran aniqligi', value: 'Full HD (1920 × 1080)' }]),
    [{ label: 'Ekran formati', value: '16:9' }, { label: 'Ekran ruxsati', value: 'Full HD (1920 × 1080)' }]);
});

test('dazmol turi: taxta va soch to‘g‘rilagich "Oddiy dazmol" emas; taxminiy filtr turi mahsulot parametrlariga yozilmaydi', () => {
  const f = lib('smart-filters');
  const kind = (title) => f.attributesOf({ title, source: '' }, f.facetsFor('iron')).kind;
  assert.deepStrictEqual(['Dazmol taxtasi Millenium MM 450', 'Philips BHH880/00 soch uchun dazmol', 'Утюг Philips DST5020/26', 'Отпариватель Philips STE3180'].map(kind), [[], [], ['Oddiy dazmol'], ['Bug‘lagich']]);
  const { factsFromTitle } = lib('title-facts');
  for (const t of ['Dazmol taxtasi Millenium MM 450', 'Утюг Philips DST5020/26', 'Конвектор Ballu 1500 Вт', 'Погружной блендер Braun 600 Вт']) assert.ok(!factsFromTitle(t).some((r) => r.label === 'Turi'), t);
});

test('maslahatchi: suhbat so‘zlari qidiruvga bormaydi, maydon va oila soni o‘lcham filtriga aylanadi, davomli savol oldingi qidiruvga qo‘shiladi', () => {
  const { planReply, sizeAdvice } = lib('adviser');
  const f = lib('smart-filters');
  const none = { query: '', type: null, hasItems: false };
  const tv = { query: 'Samsung televizor', type: 'tv', hasItems: true };
  const q = (t, c = none) => planReply(t, c).query;
  assert.deepStrictEqual(['qaysi televizor yaxshi?', 'Samsung UE43T5300AU', 'iphone 15', 'Artel muzlatgich 5,5 mln gacha', 'muddatli to‘lovga muzlatgich'].map((t) => q(t)),
    ['televizor', 'Samsung UE43T5300AU', 'iphone 15', 'Artel muzlatgich 5,5 mln gacha', 'muzlatgich']);
  assert.deepStrictEqual(['LG si bormi?', '5 mln gacha', '4K kerak', 'iphone 15'].map((t) => q(t, tv)), ['televizor LG', 'Samsung televizor 5 mln gacha', 'Samsung televizor 4K', 'iphone 15']);
  const ac = planReply('20 kv xonaga Artel konditsioner 5 mln gacha', none);
  assert.deepStrictEqual([ac.query, ac.facets], ['Artel konditsioner 5 mln gacha', { btu: ['7–9 (25 m² gacha)'] }]);
  const sized = { query: 'konditsioner', type: 'ac', hasItems: true, facets: ac.facets };
  assert.deepStrictEqual([planReply('Artelniki bormi?', sized), planReply('12000 btu', sized).facets], [{ kind: 'search', query: 'konditsioner Artel', facets: ac.facets }, undefined]);
  assert.deepStrictEqual(['salom', 'Kafolati qanday?', 'bugun ob-havo qanday?', 'Eng arzoni qaysi?'].map((t) => { const p = planReply(t, tv); return p.topic || p.kind; }), ['hello', 'warranty', 'other', 'cheapest']);
  // Filtr qiymatlari smart-filters dagi nomlar bilan aynan bir xil bo'lishi shart
  for (const [type, unit] of [['ac', 'kv'], ['washing', 'kishi'], ['fridge', 'kishi'], ['water_heater', 'kishi']]) for (let n = 1; n <= 90; n++) {
    const a = sizeAdvice(type, `${n} ${unit}`);
    for (const [id, vals] of Object.entries(a?.facets || {})) for (const v of vals) assert.ok(f.facetsFor(type).find((x) => x.id === id).order.includes(v), `${type} ${v}`);
  }
});

test('kir yuvish mashinasi: nomida yozilgan kg saqlangan parametrdan ustun', () => {
  const f = lib('smart-filters');
  const load = (title, value) => f.attributesOf({ title, source: '', specs: [{ label: 'Yuklash hajmi', value }] }, f.facetsFor('washing')).load;
  assert.deepStrictEqual([load('Yarim avtomatik kir yuvish mashinasi Artel-TG70P 7kg Nature01', '8 kg'), load('Стиральная машина LG F2Y1HS6W', '7 kg')], [['7 kg'], ['7 kg']]);
});

test('brend: model yoki kirish nomi brend deb olinmaydi', () => {
  const b = require(path.join(out, 'js', 'components', 'product', 'brand.js'));
  assert.deepStrictEqual(['Quloqchin Anker Soundcore Liberty 4', 'Soundcore Liberty 4 NC', 'Monitor Gigabyte AORUS Elite 27', 'Наушники Guess Bluetooth, AUX', 'Кондиционер AUX ASW-H09A4', 'AUX konditsioner 12', 'Стиральная машина Elite WM-4088', 'Televizor Samsung 43"'].map(b.filterBrand),
    ['Anker', 'Anker', 'Gigabyte', 'Boshqa', 'AUX', 'AUX', 'Elite', 'Samsung']);
});

(async () => {
let ok = 0;
for (const [n, f] of tests) { try { await f(); ok++; console.log('  ✓', n); } catch (e) { console.log('  ✗', n, '\n     ', e.message); } }
console.log(`\n${ok} o'tdi, ${tests.length - ok} yiqildi`);
process.exit(ok === tests.length ? 0 : 1);
})();
