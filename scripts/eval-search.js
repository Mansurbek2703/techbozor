#!/usr/bin/env node
/**
 * Qidiruv sifati baholovchisi (mustaqil, /api/ai/agent natijalariga qarab):
 *   BASE_URL=http://127.0.0.1:3000 node scripts/eval-search.js [--json out.json]
 * Har so'rov uchun: natija soni, rasmli %, shubhali narx (<1000 yoki median/20 dan past, median*20 dan baland),
 * mahsulot emas sahifa (kategoriya/katalog/bosh sahifa), kutilmagan aksessuar, kalit so'z mosligi.
 */
const BASE = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const CASES = [
  { q: 'samsung a15', must: [['samsung', 'самсунг'], ['a15', 'a 15', 'а15']] },
  { q: 'iphone 15 128gb', must: [['iphone', 'айфон'], ['15']] },
  { q: 'macbook laminat', must: [['macbook', 'макбук'], ['plenka', 'laminat', 'пленк', 'наклейк', 'винил', 'skin', 'himoya', 'покрыти', 'защит', 'stiker', 'стикер']] },
  { q: 'telefon sotib olmoqchiman', must: [['telefon', 'smartfon', 'смартфон', 'телефон', 'iphone', 'galaxy', 'redmi', 'honor', 'xiaomi', 'phone']] },
  { q: 'konditsioner', must: [['konditsioner', 'кондиционер', 'inverter', 'btu', 'split', 'сплит']] },
  { q: 'paypoqlar qishgi', must: [['paypoq', 'носк', 'носоч', 'socks']] },
  { q: 'artel muzlatgich', must: [['artel', 'артел'], ['muzlatgich', 'холодильник', 'sovutgich', 'refrigerator', 'muzlatkich']] },
  { q: 'kir yuvish mashinasi 7 kg', must: [['kir yuvish', 'стиральн', 'washing']] },
  { q: 'televizor 55 dyuym', must: [['televizor', 'телевизор', 'tv'], ['55']] },
  { q: 'changyutgich', must: [['changyutgich', 'пылесос', 'vacuum']] },
  { q: 'arzon noutbuk talaba uchun', must: [['noutbuk', 'ноутбук', 'laptop', 'notebook', 'ideapad', 'vivobook', 'macbook', 'aspire', 'thinkpad']] },
  { q: 'elektr choynak', must: [['choynak', 'чайник', 'kettle']] },
];
const ACCESSORY = /(g['‘’ʻ]?ilof|chexol|чехол|himoya oynasi|защитн|стекло|plyonka|плёнк|пленк|kabel|кабель|zaryadlovchi|адаптер|держател|mis quvur|медн|truba|триггер|trigger)/i;
const LISTING = /\/(category|catalog|katalog|kategoriya|search)\b|\/products\/category|catalog--|^https?:\/\/[^/]+\/?(uz|ru|oz)?\/?(\?.*)?$/i;
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya' };
const tr = (s) => s.replace(/[а-яё]/g, (c) => CYR[c] ?? c);
// sarlavha ham, kalit so'z ham kirill→lotin o'giriladi: "Холодильник" = "Xolodilnik"
const norm = (s) => tr(String(s || '').toLowerCase().replace(/['‘’ʻ`]/g, "'"));
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

(async () => {
  const rows = [];
  for (const c of CASES) {
    const t = Date.now();
    let j = {};
    try {
      const r = await fetch(`${BASE}/api/ai/agent`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: c.q, turn_count: 2, region: 'Toshkent shahri' }), signal: AbortSignal.timeout(90000) });
      j = await r.json();
    } catch (e) { j = { error: e.message }; }
    const ms = Date.now() - t;
    const p = j.products || [];
    const prices = p.map((x) => Number(x.priceNumber) || 0);
    const med = median(prices.filter((x) => x >= 1000));
    const wantsAcc = ACCESSORY.test(c.q) || /laminat|plenka|chexol/.test(c.q);
    const badPrice = p.filter((x) => { const n = Number(x.priceNumber) || 0; return n < 1000 || (med && (n < med / 20 || n > med * 20)); });
    const listing = p.filter((x) => LISTING.test(x.link || ''));
    const acc = wantsAcc ? [] : p.filter((x) => ACCESSORY.test(x.title));
    const relevant = p.filter((x) => c.must.every((g) => g.some((w) => norm(x.title).includes(norm(w)))));
    const withImg = p.filter((x) => /^https?:\/\//.test(x.thumbnail || ''));
    const good = p.filter((x) => !badPrice.includes(x) && !listing.includes(x) && !acc.includes(x) && relevant.includes(x));
    rows.push({ q: c.q, alt: Boolean(j.data?.search_quality?.alternatives), n: p.length, good: good.length, relevant: relevant.length, badPrice: badPrice.length, listing: listing.length, acc: acc.length, img: withImg.length, ms, reply: String(j.ai_reply || j.message || j.error || '').slice(0, 140) });
  }
  const pad = (s, n) => String(s).padEnd(n);
  console.log(pad('so‘rov', 28), 'natija  yaxshi  mos  narx✗  sahifa✗  aks✗  rasm   vaqt');
  for (const r of rows) console.log(pad(r.q + (r.alt ? ' (o‘xshash)' : ''), 28), pad(r.n, 7), pad(r.good, 7), pad(r.relevant, 4), pad(r.badPrice, 6), pad(r.listing, 8), pad(r.acc, 5), pad(`${r.n ? Math.round(100 * r.img / r.n) : 0}%`, 6), `${(r.ms / 1000).toFixed(1)}s`);
  const T = (k) => rows.reduce((s, r) => s + r[k], 0);
  const n = T('n');
  console.log(`\nJAMI: ${n} natija | yaxshi ${T('good')} (${n ? Math.round(100 * T('good') / n) : 0}%) | shubhali narx ${T('badPrice')} | sahifa ${T('listing')} | aksessuar ${T('acc')} | rasm ${n ? Math.round(100 * T('img') / n) : 0}% | o‘rtacha ${(T('ms') / rows.length / 1000).toFixed(1)}s | bo‘sh natija: ${rows.filter((r) => !r.n).length}`);
  console.log('\nAI javoblari:'); for (const r of rows) console.log(` • ${r.q}: ${r.reply}`);
  const oi = process.argv.indexOf('--json'); if (oi > 0) require('fs').writeFileSync(process.argv[oi + 1], JSON.stringify(rows, null, 1));
})();
