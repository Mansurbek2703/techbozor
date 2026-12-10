/**
 * Bot uchun ma'lumotlar qatlami (PostgreSQL). Sessiyalar va getUpdates offset ham bazada —
 * bot qayta ishga tushsa ro'yxatdan o'tish jarayoni va o'qilgan xabarlar yo'qolmaydi/takrorlanmaydi.
 */
const crypto = require('crypto');
const { getPool } = require('./index');

const q = (text, params = []) => getPool().query(text, params).then((r) => r.rows);
const newId = (prefix) => `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

async function getSession(chatId) {
  const rows = await q('SELECT data FROM bot_sessions WHERE chat_id=$1', [String(chatId)]);
  return rows[0] ? rows[0].data : { step: 'IDLE' };
}
async function setSession(chatId, data) {
  await q(`INSERT INTO bot_sessions (chat_id, data) VALUES ($1, $2)
           ON CONFLICT (chat_id) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`, [String(chatId), JSON.stringify(data)]);
}
async function deleteSession(chatId) {
  await q('DELETE FROM bot_sessions WHERE chat_id=$1', [String(chatId)]);
}
async function getOffset() {
  const rows = await q(`SELECT value FROM bot_state WHERE key='last_update_id'`);
  return rows[0] ? Number(rows[0].value) || 0 : 0;
}
async function setOffset(id) {
  await q(`INSERT INTO bot_state (key, value) VALUES ('last_update_id', $1)
           ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [String(id)]);
}
async function upsertTgUser({ tgId, username = '', firstName = '' }) {
  await q(`INSERT INTO tg_users (tg_id, username, first_name) VALUES ($1, $2, $3)
           ON CONFLICT (tg_id) DO UPDATE SET
             username = CASE WHEN EXCLUDED.username = '' THEN tg_users.username ELSE EXCLUDED.username END,
             first_name = CASE WHEN EXCLUDED.first_name = '' THEN tg_users.first_name ELSE EXCLUDED.first_name END,
             updated_at = now()`, [String(tgId), username, firstName]);
}
async function getSellerByTelegramId(tgId) {
  const rows = await q('SELECT id, shop_name, is_blocked FROM sellers WHERE telegram_id=$1', [String(tgId)]);
  return rows[0] || null;
}
/** Bitta Telegram akkaunt — bitta sotuvchi (telegram_id UNIQUE). Takror bo'lsa null qaytadi. */
async function createTelegramSeller(s) {
  const id = newId('SEL');
  const login = `${String(s.shopName || 'seller').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'seller'}_${id.slice(-4).toLowerCase()}`;
  const rows = await q(
    `INSERT INTO sellers (id, telegram_id, telegram_username, login, shop_name, owner_name, phone, seller_type, regions, categories, delivery_agreed)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'business',$8,$9,true)
     ON CONFLICT (telegram_id) DO NOTHING RETURNING id, shop_name, owner_name, phone, regions`,
    [id, String(s.telegramId), s.telegramUsername || '', login, s.shopName, s.ownerName, s.phone, s.regions, s.categories]
  );
  return rows[0] || null;
}

module.exports = { getSession, setSession, deleteSession, getOffset, setOffset, upsertTgUser, getSellerByTelegramId, createTelegramSeller };
