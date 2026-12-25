#!/usr/bin/env node
/**
 * Yangi versiya saqlangan parametrlarni qanday o'qishini ishlab turgan versiya bilan solishtiradi. FAQAT O'QIYDI:
 * bazaga yozmaydi, sahifa ochmaydi, AI chaqirmaydi. Natija — qisqa matn (mahsulot nomi va parametr qatorlari).
 *
 *   node scripts/specs-diff.js --old /ishlab/turgan/versiya/papkasi
 */
require('./load-env')();
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { Pool } = require('pg');

const root = path.join(__dirname, '..');
const at = process.argv.indexOf('--old');
const oldRoot = at > 0 && process.argv[at + 1] ? path.resolve(process.argv[at + 1]) : null;
if (!oldRoot || !fs.existsSync(path.join(oldRoot, 'src', 'lib', 'product-specs.ts'))) {
  console.error('--old: ishlab turgan versiya papkasi kerak (ichida src/lib/product-specs.ts bo‘lsin)');
  process.exit(1);
}

// ---------------------------------------------------------------- ikki versiyani yonma-yon yuklash
const INNER = ['cleanRows', 'mergeSpecs', 'isEnough', 'missingCore', 'withoutColour', 'keyOf', 'titleExtras', 'SHAPE', 'SEED'];
const trees = [];
const resolve = Module._resolveFilename;
Module._resolveFilename = function (id, parent, ...rest) {
  const t = id.startsWith('@/') && trees.find((x) => String(parent && parent.filename).startsWith(x + path.sep));
  return resolve.call(this, t ? path.join(t, id.slice(2)) : id, parent, ...rest);
};
function loadTree(name, dir) {
  const out = path.join(root, '.test-build', `diff-${name}`);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const js = path.join(out, 'js');
  fs.writeFileSync(path.join(out, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { outDir: js, rootDir: path.join(dir, 'src'), module: 'commonjs', target: 'es2020', skipLibCheck: true, esModuleInterop: true, resolveJsonModule: true, jsx: 'react-jsx', baseUrl: dir, paths: { '@/*': ['src/*'] }, typeRoots: [path.join(root, 'node_modules', '@types')] },
    files: [path.join(dir, 'src', 'lib', 'product-specs.ts')],
  }));
  try {
    execFileSync(process.execPath, [path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', path.join(out, 'tsconfig.json')], { stdio: 'pipe' });
  } catch (e) {
    if (!fs.existsSync(path.join(js, 'lib', 'product-specs.js'))) throw new Error(String(e.stdout || e.message).slice(0, 800));
  }
  trees.push(js);
  const file = path.join(js, 'lib', 'product-specs.js');
  fs.appendFileSync(file, `\nexports.__inner = { ${INNER.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ')} };\n`);
  const lib = (f) => require(path.join(js, 'lib', `${f}.js`));
  return { ...lib('product-specs'), ...lib('product-specs').__inner, ...lib('appliances'), ...lib('specialties'), ...lib('text-normalize') };
}

/** Ishlab turgan versiyadagi guruhlash (u yerda alohida funksiya emas) */
function oldGroups(L, offers) {
  const map = new Map();
  for (const r of offers) {
    const cls = L.classifyTitle(r.title);
    if (cls.kind === 'accessory') continue;
    const type = cls.type || L.classifyTitle((L.getMarketCategory(r.category_key) || {}).label || '').type;
    if (!type || !type.household) continue;
    const key = L.modelStoreKey(r.title) || `t:${L.keyOf(r.title)}`;
    const g = map.get(key) || { key, title: r.title, type: type.key, offers: 0, titles: [] };
    g.offers++;
    g.titles.push(r.title);
    map.set(key, g);
  }
  return [...map.values()];
}

const short = (s, n = 70) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const bump = (m, k, ex) => { const v = m.get(k) || { n: 0, ex: [] }; v.n++; if (ex && v.ex.length < 5 && !v.ex.some((x) => x.split(' | ')[1] === ex.split(' | ')[1])) v.ex.push(ex); m.set(k, v); };
const top = (m, n) => [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, n);

async function main() {
  const O = loadTree('old', oldRoot);
  const N = loadTree('new', root);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, options: '-c default_transaction_read_only=on' });
  const offers = (await pool.query("SELECT category_key, title, url, ai_found FROM catalog_offers WHERE url <> '' ORDER BY ai_found, id")).rows;
  const stored = new Map((await pool.query("SELECT product_key, title, specs, sources, status FROM product_specs WHERE status <> 'working'")).rows.map((r) => [r.product_key, r]));
  await pool.end();

  const open = offers.filter((o) => !/^https?:\/\/([^/]+\.)?zoodmall\./i.test(o.url));
  const gOld = O.groupModels ? O.groupModels(open) : oldGroups(O, offers);
  const gNew = N.groupModels(open);
  const newOf = new Map(); // sarlavha → yangi guruh
  const byKey = new Map(gNew.map((g) => [g.key, g]));
  for (const g of gNew) for (const k of g.also) byKey.set(k, g);
  for (const o of offers) { const k = N.modelStoreKey(o.title) || `t:${N.keyOf(o.title)}`; if (byKey.has(k)) newOf.set(o.title, byKey.get(k)); }

  // Ishlab turgan versiyaning o'z qoidalari bo'lsa (turkum sahifasi, eski kalitlar), "eski" tomoni ham shular bilan o'qiladi
  const readOld = (k) => (stored.has(k) ? (O.storedRows ? O.storedRows(stored.get(k)) : O.cleanRows(stored.get(k).specs)) : []);
  const readNew = (k) => (stored.has(k) ? N.storedRows(stored.get(k)) : []);
  const seedOld = (g) => ((O.SEED[g.key.slice(2)] || {}).rows || []).map(([label, value]) => ({ label, value }));
  const direct = (g, read) => { const own = g.key.startsWith('t:'); const r = read(own ? g.key.slice(2) : g.key); return own ? r : N.withoutColour(r); };
  const withFacts = (L, g, rows) => L.mergeSpecs(rows, L.titleExtras(g), false);
  const memo = (f) => { const m = new Map(); return (g) => { if (!m.has(g)) m.set(g, f(g)); return m.get(g); }; };
  const liveRows = memo((g) => (O.rowsOfGroup ? withFacts(O, g, O.mergeSpecs([g.key, ...g.also].reduce((all, k) => O.mergeSpecs(all, O.seedRows(k.slice(2)), false), []), O.rowsOfGroup(g, readOld), false)) : liveDirect(g)));
  const liveDirect = (g) => withFacts(O, g, O.mergeSpecs(seedOld(g), readOld(g.key.startsWith('t:') ? g.key.slice(2) : g.key), false));
  const oldClean = memo((g) => withFacts(O, g, N.rowsOfGroup(g, readOld)));
  const noAlias = memo((g) => withFacts(N, g, direct(g, readNew)));
  const recNew = (k) => ({ rows: readNew(k), sources: (stored.get(k) || {}).sources || [] });
  const noSeed = memo((g) => withFacts(N, g, N.recordOfGroup(g, recNew).rows));
  const final = memo((g) => withFacts(N, g, N.recordOfGroup(g, recNew, N.seedOfGroup(g)).rows));

  console.log(`Takliflar: ${offers.length}, saqlangan yozuvlar: ${stored.size}, modellar: eski ${gOld.length}, yangi ${gNew.length}`);
  console.log('\n1. TO‘LIQ / QISMAN / DEYARLI BO‘SH            eski mezon            yangi mezon');
  const count = (list, rows) => [O, N].map((L) => { const c = [0, 0, 0]; for (const g of list) { const r = rows(g); c[L.isEnough(g.type, r) ? 0 : r.length >= 4 ? 1 : 2]++; } return c.join(' / ').padEnd(22); }).join('');
  for (const [label, list, rows] of [
    ['ishlab turgan versiya', gOld, liveRows],
    ['yangi kalit + eski kalitlar, eski tozalash', gNew, oldClean],
    ['faqat yangi kalit, yangi tozalash', gNew, noAlias],
    ['yangi kalit + eski kalitlar, yangi tozalash', gNew, noSeed],
    ['  o‘sha + qo‘lda to‘ldirilgan modellar', gNew, final],
  ]) console.log(label.padEnd(46), count(list, rows));

  // ------------------------------------------------------------ to'liqligini yo'qotgan modellar (eski mezonda)
  const why = new Map();
  const lacking = new Map();
  const seen = new Set();
  let same = 0; let merged = 0;
  for (const g of gOld) {
    if (!O.isEnough(g.type, liveRows(g))) continue;
    const n = newOf.get(g.title);
    if (!n) { bump(why, 'yangi ro‘yxatda yo‘q (yopilgan do‘kon yoki aksessuar)', `${short(g.title)} | ${g.key}`); continue; }
    if (seen.has(n)) merged++;
    seen.add(n);
    if (O.isEnough(n.type, final(n))) { same++; continue; }
    const miss = O.missingCore(n.type, final(n));
    bump(why, n.type !== g.type ? 'turi boshqacha aniqlandi' : !O.isEnough(n.type, oldClean(n)) ? 'saqlangan ma’lumot yangi kalitda topilmadi yoki rangi olib tashlandi' : 'qatorlar tozalashda tushib qoldi',
      `${short(g.title)} | ${g.key} → ${n.key}, ${liveRows(g).length} → ${final(n).length} qator, yetishmaydi: ${miss.join('; ') || '8 qatordan kam'}`);
    for (const x of miss) bump(lacking, `${n.type}: ${x}`);
  }
  console.log(`\n2. Eski mezonda to‘liq bo‘lgan modellar: to‘liqligicha qoldi ${same} (shundan ${merged} tasi boshqa yozilishi bilan birlashdi)`);
  for (const [k, v] of top(why, 6)) { console.log(` ${v.n} — ${k}`); for (const e of v.ex) console.log(`     ${e}`); }
  if (lacking.size) console.log(` Yetishmayotgan: ${top(lacking, 12).map(([k, v]) => `${k} ${v.n}`).join(', ')}`);

  // ------------------------------------------------------------ qoidalar bo'yicha tushgan qatorlar
  const rules = new Map();
  const renamed = new Map();
  const lt = N.latin;
  for (const g of gNew) {
    for (const k of [g.key.startsWith('t:') ? g.key.slice(2) : g.key, ...g.aliases]) {
      const rec = stored.get(k);
      if (!rec) continue;
      const kept = new Map(readNew(k).map((r) => [lt(r.label), r]));
      const listing = (rec.sources || []).some((s) => N.isListingUrl(String((s || {}).url || '')));
      for (const r of readOld(k)) {
        if (kept.has(lt(r.label))) continue;
        const ex = `${short(g.title, 60)} | ${r.label} = ${short(r.value, 60)}`;
        if (listing) { bump(rules, 'turkum sahifasidan olingan yozuv', ex); continue; }
        const alone = N.cleanRows([r])[0];
        if (alone && lt(alone.label) !== lt(r.label)) { bump(kept.has(lt(alone.label)) ? renamed : rules, `${r.label} → ${alone.label}${kept.has(lt(alone.label)) ? '' : ' (nomi o‘zgargach, boshqa qator bilan zid)'}`, ex); continue; }
        if (alone) { bump(rules, 'bir parametrga ikki xil son', ex); continue; }
        const shape = N.SHAPE.find(([re, ok]) => re.test(lt(r.label)) && !ok(r.value));
        bump(rules, shape ? `qiymati nomiga mos emas: ${short(String(shape[0]), 60)}` : 'yetkazib berish, narx yoki reklama matni', ex);
      }
    }
  }
  console.log('\n3. TOZALASHDA TUSHGAN QATORLAR (qoida bo‘yicha)');
  for (const [k, v] of top(rules, 11)) { console.log(` ${v.n} — ${k}`); for (const e of v.ex) console.log(`     ${e}`); }
  if (rules.size > 11) console.log(` … yana ${rules.size - 11} qoida, ${top(rules, 1e9).slice(11).reduce((s, [, v]) => s + v.n, 0)} qator`);
  console.log(` Nomi o‘zgargan, lekin saqlangan: ${top(renamed, 10).map(([k, v]) => `${k} (${v.n})`).join('; ') || 'yo‘q'}`);

  // ------------------------------------------------------------ bir eski kalit — bir necha yangi model
  const owners = new Map();
  for (const t of new Set(offers.map((o) => o.title))) {
    const g = newOf.get(t);
    if (g) for (const k of N.oldKeys(t)) if (stored.has(k)) owners.set(k, (owners.get(k) || new Set()).add(g.key));
  }
  const shared = [...owners.entries()].filter(([, s]) => s.size > 1);
  console.log(`\n4. Bir eski kalitga tushgan bir necha model: ${shared.length} (eski yozuvi boshqa kalitga ko‘chirilmaydi)`);
  for (const [k, s] of shared.slice(0, 10)) console.log(`     ${k} → ${[...s].slice(0, 4).join(', ')}`);

  // ------------------------------------------------------------ konditsioner: bitta kalitda inverter va oddiy nom
  const inv = (t) => /inv[ei][rn]?t[eo]r|(^|\W)inv(\W|$)/.test(lt(t)) && !/invertersiz|bez invert/.test(lt(t));
  const acs = new Map();
  for (const t of new Set(offers.map((o) => o.title))) { const g = newOf.get(t); if (g && g.type === 'ac') { const s = acs.get(g) || [[], []]; s[inv(t) ? 0 : 1].push(t); acs.set(g, s); } }
  const both = [...acs.entries()].filter(([, s]) => s[0].length && s[1].length);
  console.log(`\n   Inverter va oddiy nom bitta kalitda: ${both.length} / ${acs.size} konditsioner`);
  for (const [g, s] of both) console.log(`     ${g.key}: ${short(s[0][0], 60)} | ${short(s[1][0], 60)}`);
  const joined = gNew.filter((g) => g.also.length);
  console.log(`   Birlashgan yozilishlar: ${joined.length}`);
  for (const g of joined) console.log(`     ${g.type} ${g.key} <= ${g.also.join(' ; ')}`);

  // ------------------------------------------------------------ bitta modelning takliflari bir xil parametr ko'rsatadimi
  const seedsIn = (L, g) => [g.key, ...g.also].reduce((all, k) => L.mergeSpecs(all, L.seedRows(k.slice(2)), false), []);
  /** To'ldirishdan keyingi umumiy yozuv: guruhning hamma yozuvlari birlashgani */
  const filled = memo((g) => { const r = N.recordOfGroup(g, recNew); return { rows: N.withoutColour(r.rows), sources: r.sources }; });
  const ownOf = (g, t, read) => ({ rows: N.agreesWithTitle(t, g.type, read(N.keyOf(t))), sources: (stored.get(N.keyOf(t)) || {}).sources || [] });
  const sharedOf = (g, t, read) => { const k = N.modelStoreKey(t); return k ? { rows: N.agreesWithTitle(t, g.type, N.withoutColour(read(k))), sources: (stored.get(k) || {}).sources || [] } : { rows: [], sources: [] }; };
  /** Kartochkadagi qatorlar. mode: old — taqqoslanayotgan versiya qoidasi, new — yangi qoida, filled — yangi qoida va to'ldirishdan keyin */
  const shown = (mode, g, t) => {
    const key = N.modelStoreKey(t);
    if (mode !== 'old') return N.joinRecords(t, N.seedOfGroup(g), [mode === 'filled' && key ? filled(g) : sharedOf(g, t, readNew), ownOf(g, t, readNew)]).rows;
    const own = ownOf(g, t, readOld).rows;
    const model = key ? O.mergeSpecs(O.offerRows ? seedsIn(O, g) : O.seedRows(key.slice(2)), sharedOf(g, t, readOld).rows, false) : O.seedRows(N.keyOf(t));
    if (O.offerRows) return O.offerRows(model, own);
    return (stored.get(N.keyOf(t)) || {}).status === 'full' && own.length ? own : O.mergeSpecs(own, model, false);
  };
  const titlesOf = new Map();
  for (const o of offers) { const g = newOf.get(o.title); if (g && g.key.startsWith('m:')) titlesOf.set(g, (titlesOf.get(g) || new Set()).add(o.title)); }
  const many = [...titlesOf.entries()].filter(([, s]) => s.size > 1);
  const labels = (rows) => N.withoutColour(rows).map((r) => `${lt(r.label)}=${lt(r.value)}`).filter((x) => !/^(mahsulot turi|brend|model)=/.test(x)).sort().join('|');
  console.log(`\n   Bir necha nomda sotiladigan modellar: ${many.length}`);
  for (const [name, mode] of [['taqqoslanayotgan versiya', 'old'], ['yangi qoida', 'new'], ['yangi qoida, to‘ldirishdan keyin', 'filled']]) {
    let differ = 0; let poor = 0; const ex = [];
    for (const [g, s] of many) {
      const views = [...s].map((t) => ({ t, rows: N.withoutColour(shown(mode, g, t)) }));
      if (new Set(views.map((v) => labels(v.rows))).size < 2) continue;
      differ++;
      const n = views.map((v) => v.rows.length).sort((a, b) => a - b);
      if (n[n.length - 1] - n[0] >= 3) { poor++; if (ex.length < 6) ex.push(`${g.key}: ${n.join(', ')} qator`); }
    }
    console.log(`     ${name}: takliflari har xil parametr ko‘rsatadi ${differ}, farqi 3 qator va undan ko‘p ${poor}`);
    for (const e of ex) console.log(`       ${e}`);
  }

  // ------------------------------------------------------------ kartochkada o'zgaradigan sonli qiymatlar
  const from = (g, t, label, value) => {
    const has = (rows) => rows.some((r) => lt(r.label) === lt(label) && r.value === value);
    const site = (k) => { const x = ((stored.get(k) || {}).sources || [])[0]; return x ? `${x.url}${x.official ? ' (rasmiy)' : ''}` : k; };
    if (has(N.seedOfGroup(g))) return `qo‘lda: ${[g.key, ...g.also].flatMap((k) => (N.seedOf(k.slice(2)) || {}).sources || [])[0]}`;
    if (has(seedsIn(O, g))) return 'qo‘lda (eski)';
    for (const [name, k] of [['e’lon', N.keyOf(t)], ...[g.key, ...g.also, ...g.aliases].map((x) => ['model', x])]) if (has(readNew(k)) || has(readOld(k))) return `${name}: ${site(k)}`;
    return 'nomdan yoki hisoblangan';
  };
  const digits = (v) => (String(v).replace(/(\d)\s(?=\d{3})/g, '$1').match(/\d+(?:[.,]\d+)?/g) || []).map((x) => Number(x.replace(',', '.'))).join(' ');
  const changed = []; const lost = []; const cards = new Set();
  for (const [t, g] of newOf) {
    const was = shown('old', g, t); const now = new Map(shown('filled', g, t).map((r) => [lt(r.label), r.value]));
    for (const r of was) {
      if (!digits(r.value) || lt(r.label) === 'model') continue;
      const v = now.get(lt(r.label)); const id = `${g.key}|${lt(r.label)}|${r.value}|${v}`;
      if (cards.has(id) || (v !== undefined && digits(v) === digits(r.value))) continue;
      cards.add(id);
      (v === undefined ? lost : changed).push({ g, t, label: r.label, old: r.value, now: v });
    }
  }
  console.log(`\n   Kartochkada o‘zgaradigan sonli qiymatlar: ${changed.length} (${new Set(changed.map((c) => c.g.key)).size} model), chiqib ketadigani: ${lost.length}`);
  for (const c of changed) console.log(`     ${c.g.key} | ${c.label} | ${c.old} → ${c.now}\n       eski: ${short(from(c.g, c.t, c.label, c.old), 130)}\n       yangi: ${short(from(c.g, c.t, c.label, c.now), 130)}`);
  for (const c of lost) console.log(`     chiqadi: ${c.g.key} | ${c.label} | ${c.old} | ${short(from(c.g, c.t, c.label, c.old), 110)}`);

  // ------------------------------------------------------------ turlar bo'yicha, eski mezon
  const types = new Map();
  for (const [i, list, rows] of [[0, gOld, liveRows], [1, gNew, final]]) for (const g of list) { const t = types.get(g.type) || [0, 0, 0, 0]; t[i * 2 + 1]++; if (O.isEnough(g.type, rows(g))) t[i * 2]++; types.set(g.type, t); }
  console.log('\n5. TURLAR BO‘YICHA to‘liq/jami, eski mezon: ishlab turgan → yangi');
  const cells = [...types.entries()].sort((a, b) => (a[1][2] - a[1][0]) - (b[1][2] - b[1][0])).map(([t, c]) => `${t} ${c[0]}/${c[1]} → ${c[2]}/${c[3]}`.padEnd(38));
  for (let i = 0; i < cells.length; i += 3) console.log(` ${cells.slice(i, i + 3).join('')}`);
}
main().catch((e) => { console.error('Xato:', e.message); process.exit(1); });
