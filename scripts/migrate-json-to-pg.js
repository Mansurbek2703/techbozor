#!/usr/bin/env node
/**
 * data/techbozor_db.json → PostgreSQL. Idempotent: qayta ishga tushirilsa takror yozmaydi (ON CONFLICT DO NOTHING).
 *   node scripts/migrate-json-to-pg.js [--dry-run] [--file path/to/db.json]
 * Oxirida JSON va PG dagi sonlar solishtiriladi; mos kelmasa exit code 2.
 */
require('./load-env')();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getPool, runMigrations, closePool } = require('../db');

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const fileIdx = args.indexOf('--file');
const FILE = fileIdx >= 0 ? args[fileIdx + 1] : path.join(__dirname, '..', 'data', 'techbozor_db.json');

function hashPassword(plain) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(plain), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString('base64')}$${hash.toString('base64')}`;
}
const ts = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date().toISOString());
const arr = (v) => (Array.isArray(v) ? v.map(String) : []);
const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? Math.round(n) : 0; };

const REQ_COLS = new Set(['id','buyerName','buyerPhone','category','description','budget','region','district','specifications','durationDays','status','smsConsent','telegramUserId','telegramUsername','productTitle','currentPrice','currentStore','productUrl','adminOfferNote','assignedSellerId','assignedSellerName','aiExtracted','createdAt','expiresAt']);

async function main() {
  if (!fs.existsSync(FILE)) throw new Error(`Fayl topilmadi: ${FILE}`);
  const db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const src = {
    categories: arr(db.categories).length ? db.categories : [],
    sellers: db.sellers || [],
    products: db.products || [],
    requests: db.requests || [],
    offers: db.offers || [],
    smsLogs: db.smsLogs || [],
    tgUsers: Object.values(db.tgUsers || {}),
    adminChatIds: arr(db.adminChatIds),
  };
  console.log('[json] sonlar:', Object.fromEntries(Object.entries(src).map(([k, v]) => [k, v.length])));
  if (DRY) { console.log('[dry-run] bazaga hech narsa yozilmadi'); return; }

  await runMigrations();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    let i = 0;
    for (const c of src.categories) {
      await client.query(
        `INSERT INTO categories (id,name,icon_name,description,filters,sort_order) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [String(c.id), c.name || String(c.id), c.iconName || 'Package', c.description || '', JSON.stringify(c.filters || []), i++]);
    }
    for (const u of src.tgUsers) {
      if (!u || !u.tgId) continue;
      await client.query(
        `INSERT INTO tg_users (tg_id,phone,region,username,first_name,updated_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (tg_id) DO NOTHING`,
        [String(u.tgId), u.phone || null, u.region || null, u.username || '', u.firstName || '', ts(u.updatedAt)]);
    }
    const seenTg = new Set();
    for (const s of src.sellers) {
      // Bitta Telegram akkaunt faqat bitta sotuvchi: birinchisi (eng yangisi) qoladi, qolganlarining telegram_id si NULL
      let tg = s.telegramId ? String(s.telegramId) : null;
      if (tg && seenTg.has(tg)) { console.warn(`[ogohlantirish] ${s.id}: telegramId ${tg} takroriy — bog'lanmadi`); tg = null; }
      if (tg) seenTg.add(tg);
      const pw = s.password ? (String(s.password).startsWith('scrypt$') ? s.password : hashPassword(s.password)) : null;
      await client.query(
        `INSERT INTO sellers (id,telegram_id,telegram_username,login,password_hash,shop_name,owner_name,phone,seller_type,regions,categories,delivery_agreed,is_verified,is_blocked,rating,created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT (id) DO NOTHING`,
        [s.id, tg, s.telegramUsername || '', s.login || s.id.toLowerCase(), pw, s.shopName || 'Do‘kon', s.ownerName || '', s.phone || '',
         s.sellerType || 'business', arr(s.regions), arr(s.categories), Boolean(s.deliveryAgreed), s.isVerified !== false,
         Boolean(s.isBlocked), Number(s.rating) || 5, ts(s.createdAt)]);
    }
    for (const p of src.products) {
      const price = num(p.price);
      if (!p.sellerId || price <= 0) { console.warn(`[o'tkazildi] mahsulot ${p.id}: sellerId/narx yo'q`); continue; }
      await client.query(
        `INSERT INTO seller_products (id,seller_id,category,category_name,name,brand,model,price,condition,specifications,custom_attributes,image_url,region,in_stock,warranty,delivery,description,created_at)
         SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18 WHERE EXISTS (SELECT 1 FROM sellers WHERE id=$2)
         ON CONFLICT (id) DO NOTHING`,
        [p.id, p.sellerId, p.category || 'other', p.categoryName || null, p.name || p.title || 'Mahsulot', p.brand || '', p.model || '', price,
         p.condition || 'new', JSON.stringify(p.specifications || {}), JSON.stringify(p.customAttributes || {}), p.imageUrl || '',
         p.region || 'Toshkent shahri', p.inStock !== false, p.warranty || '', p.delivery || '', p.description || '', ts(p.createdAt)]);
    }
    for (const r of src.requests) {
      const extra = Object.fromEntries(Object.entries(r).filter(([k]) => !REQ_COLS.has(k)));
      const created = ts(r.createdAt);
      const expires = r.expiresAt ? ts(r.expiresAt) : new Date(Date.parse(created) + (Number(r.durationDays) || 7) * 86400000).toISOString();
      await client.query(
        `INSERT INTO requests (id,buyer_name,buyer_phone,category,description,budget,region,district,specifications,duration_days,status,sms_consent,
           telegram_user_id,telegram_username,product_title,current_price,current_store,product_url,admin_offer_note,assigned_seller_id,assigned_seller_name,ai_extracted,extra,created_at,expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,
           (SELECT id FROM sellers WHERE id=$20),$21,$22,$23,$24,$25) ON CONFLICT (id) DO NOTHING`,
        [r.id, r.buyerName || '', r.buyerPhone || '', r.category || 'other', r.description || '', num(r.budget), r.region || 'Toshkent shahri',
         r.district || '', JSON.stringify(r.specifications || {}), Number(r.durationDays) || 7, r.status || 'active', r.smsConsent !== false,
         r.telegramUserId ? String(r.telegramUserId) : null, r.telegramUsername || null, r.productTitle || null, r.currentPrice || null,
         r.currentStore || null, r.productUrl || null, r.adminOfferNote || null, r.assignedSellerId || null, r.assignedSellerName || null,
         r.aiExtracted ? JSON.stringify(r.aiExtracted) : null, JSON.stringify(extra), created, expires]);
    }
    for (const o of src.offers) {
      await client.query(
        `INSERT INTO offers (id,request_id,seller_id,seller_name,seller_shop_name,seller_phone,seller_region,product_name,brand,model,price,condition,description,image_url,status,created_at)
         SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16 WHERE EXISTS (SELECT 1 FROM requests WHERE id=$2)
         ON CONFLICT (id) DO NOTHING`,
        [o.id, o.requestId, o.sellerId || '', o.sellerName || '', o.sellerShopName || '', o.sellerPhone || '', o.sellerRegion || '',
         o.productName || '', o.brand || '', o.model || '', num(o.price), o.condition || 'new', o.description || '', o.imageUrl || null,
         o.status || 'sent', ts(o.createdAt)]);
    }
    for (const l of src.smsLogs) {
      await client.query(
        `INSERT INTO sms_logs (id,recipient_phone,recipient_type,recipient_name,message,status,cost_som,related_request_id,related_offer_id,sent_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [l.id, l.recipientPhone || '', l.recipientType || 'buyer', l.recipientName || '', l.message || '', l.status || 'sent',
         num(l.costSoM), l.relatedRequestId || null, l.relatedOfferId || null, ts(l.sentAt)]);
    }
    for (const id of src.adminChatIds) {
      await client.query('INSERT INTO admin_chat_ids (chat_id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
    }
    const st = db.adminStats || {};
    for (const key of ['totalAiQueries', 'totalSmsSpentSoM']) {
      await client.query('UPDATE admin_stats SET value = GREATEST(value, $2) WHERE key=$1', [key, num(st[key])]);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }

  // Tekshiruv: JSON dagi har bir ID PG da bormi
  const pool = getPool();
  const check = [
    ['sellers', 'sellers', src.sellers],
    ['seller_products', 'products', src.products.filter((p) => p.sellerId && num(p.price) > 0)],
    ['requests', 'requests', src.requests],
    ['offers', 'offers', src.offers],
    ['sms_logs', 'smsLogs', src.smsLogs],
    ['categories', 'categories', src.categories],
  ];
  let mismatch = false;
  for (const [table, key, list] of check) {
    const ids = list.map((x) => String(x.id));
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE id = ANY($1)`, [ids]);
    const ok = rows[0].n === ids.length;
    if (!ok) mismatch = true;
    console.log(`[tekshiruv] ${key}: json=${ids.length} pg=${rows[0].n} ${ok ? 'OK' : 'MOS EMAS'}`);
  }
  const tg = await pool.query('SELECT count(*)::int AS n FROM tg_users WHERE tg_id = ANY($1)', [src.tgUsers.map((u) => String(u.tgId))]);
  console.log(`[tekshiruv] tgUsers: json=${src.tgUsers.length} pg=${tg.rows[0].n}`);
  if (tg.rows[0].n !== src.tgUsers.length) mismatch = true;
  if (mismatch) process.exitCode = 2;
}

main()
  .catch((e) => { console.error('[xato]', e.message); process.exitCode = 1; })
  .finally(() => closePool());
