#!/usr/bin/env node
/**
 * Bozor bazasini yig'ish (brendlar, modellar, do'konlardagi narxlar). Ishlab turgan ilovaning ichki manzilini chaqiradi,
 * shuning uchun ilova (iq-web) ishga tushgan bo'lishi kerak.
 *
 *   node scripts/collect-catalog.js --hours 2 --budget 40            # 2 soat, AI xarajati 40 USD dan oshmaydi
 *   node scripts/collect-catalog.js --minutes 5 --budget 2 --ai 1    # qisqa sinov
 *   node scripts/collect-catalog.js --status                         # oxirgi seans va baza holati
 *   node scripts/collect-catalog.js --stop                           # ishlayotgan seansni to'xtatish
 *
 * --model <id>   AI modeli (standart: ANTHROPIC_MODEL)      --ai <n>     parallel AI ishchilar (standart 4)
 * --stores <n>   do'kon parserlari ishchilari (standart 2)
 * Serverda fon rejimida:  pm2 start scripts/collect-catalog.js --name iq-catalog --no-autorestart -- --hours 2 --budget 40
 */
require('./load-env')();
const crypto = require('crypto');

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
const stamp = () => new Date().toTimeString().slice(0, 8);

async function call(body, timeoutMs = 240000) {
  const res = await fetch(`${BASE}/api/catalog/collect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-cron-key': KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || !json.success) throw new Error(`HTTP ${res.status} ${json && json.error ? json.error : ''}`.trim());
  return json;
}

function printStatus(s) {
  const r = s.run;
  if (r) {
    console.log(
      `Seans #${r.id}: ${r.status} · model ${r.model} · sarf $${r.spentUsd.toFixed(2)} / $${r.budgetUsd.toFixed(2)} · ` +
        `AI chaqiruv ${r.aiCalls} · web qidiruv ${r.webSearches} · token ${r.inputTokens} kirish / ${r.outputTokens} chiqish`
    );
    console.log(`  boshlangan ${r.startedAt} · muddat ${r.deadlineAt}`);
  } else console.log('Seans hali ochilmagan');
  const queue = Object.entries(s.tasks)
    .map(([k, v]) => `${k}{${Object.entries(v).map(([st, n]) => `${st}:${n}`).join(' ')}}`)
    .join('  ');
  console.log('Navbat:', queue || 'bo‘sh');
  const st = s.stats;
  console.log(`Baza: ${st.models} model · ${st.offers} taklif (${st.fresh} tasi oxirgi 24 soatda) · ${st.brands} brend · ${st.stores} do‘kon · ${st.categories} toifa`);
}

async function main() {
  if (arg('status')) return printStatus(await call({ action: 'status' }, 30000));
  if (arg('stop')) {
    const s = await call({ action: 'status' }, 30000);
    if (s.run && s.run.status === 'running') await call({ action: 'stop', runId: s.run.id, reason: 'stopped' }, 30000);
    return printStatus(await call({ action: 'status' }, 30000));
  }

  const minutes = arg('minutes') ? Number(arg('minutes')) : Number(arg('hours', 2)) * 60;
  const budgetUsd = Number(arg('budget', 0));
  if (!(budgetUsd > 0)) {
    console.error('--budget <USD> ko‘rsating: AI xarajati shu summadan oshmaydi');
    process.exit(1);
  }
  const aiWorkers = Math.max(0, Math.min(8, Number(arg('ai', 4))));
  const storeWorkers = Math.max(0, Math.min(4, Number(arg('stores', 2))));
  const model = arg('model') && arg('model') !== true ? String(arg('model')) : undefined;

  const started = await call({ action: 'start', minutes, budgetUsd, model }, 60000);
  const runId = started.run.id;
  const deadline = new Date(started.run.deadlineAt).getTime();
  console.log(
    `[${stamp()}] Seans #${runId} boshlandi: ${minutes} daqiqa, byudjet $${budgetUsd}, model ${started.run.model}, ` +
      `AI ishchi ${aiWorkers}, do‘kon ishchi ${storeWorkers}, yangi vazifa ${started.seeded}`
  );

  let aiAlive = aiWorkers;
  const done = { brands: 0, models: 0, prices: 0, sweep: 0 };
  let errors = 0;

  async function worker(lane) {
    let idleRounds = 0;
    while (Date.now() < deadline) {
      let out;
      try {
        out = (await call({ action: 'step', runId, lane })).outcome;
      } catch (e) {
        // ilova qayta ishga tushayotgan bo'lishi mumkin (deploy) — biroz kutib davom etamiz
        errors++;
        console.warn(`[${stamp()}] ${lane}: ${e.message}`);
        await sleep(8000);
        continue;
      }
      if (out.state === 'stopped') {
        const why = out.reason === 'budget' ? 'byudjet tugadi' : out.reason === 'deadline' ? 'muddat tugadi' : 'seans yopilgan';
        console.log(`[${stamp()}] ${lane} to‘xtadi: ${why}`);
        break;
      }
      if (out.state === 'idle') {
        idleRounds++;
        // AI navbati bo'sh: brendlar vazifasi yangi modellar qo'shishi mumkin, shuning uchun bir necha marta qayta tekshiriladi.
        // Do'kon navbati: AI ishchilar ishlayotgan ekan, yangi model vazifalari kelishi kutiladi.
        if (lane === 'ai' ? idleRounds >= 6 : aiAlive === 0 && idleRounds >= 3) break;
        await sleep(5000);
        continue;
      }
      idleRounds = 0;
      done[out.kind] = (done[out.kind] || 0) + 1;
      if (out.result && out.result.error) errors++;
      if (lane === 'ai') console.log(`[${stamp()}] ${out.task} → ${JSON.stringify(out.result)} ($${out.costUsd.toFixed(3)})`);
      if (lane === 'stores') await sleep(700); // do'kon saytlariga yuklamani kamaytirish
    }
    if (lane === 'ai') aiAlive--;
  }

  const reporter = setInterval(async () => {
    try {
      const s = await call({ action: 'status', runId }, 30000);
      console.log(
        `[${stamp()}] holat: sarf $${s.run.spentUsd.toFixed(2)}/$${s.run.budgetUsd} · bajarildi brands ${done.brands}, models ${done.models}, ` +
          `prices ${done.prices}, sweep ${done.sweep} · baza ${s.stats.models} model, ${s.stats.offers} taklif, ${s.stats.brands} brend, ` +
          `${s.stats.stores} do‘kon · xato ${errors}`
      );
    } catch {
      /* keyingi safar */
    }
  }, 120000);

  await Promise.all([
    ...Array.from({ length: aiWorkers }, () => worker('ai')),
    ...Array.from({ length: storeWorkers }, () => worker('stores')),
  ]);
  clearInterval(reporter);
  await call({ action: 'stop', runId, reason: Date.now() >= deadline ? 'deadline' : 'finished' }, 30000).catch(() => {});
  console.log(`[${stamp()}] Yakunlandi.`);
  printStatus(await call({ action: 'status', runId }, 30000));
}

main().catch((e) => {
  console.error('XATO:', e.message);
  process.exit(1);
});
