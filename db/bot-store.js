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
async function upsertTgUser({ tgId, username = '', firstName = '', phone = null }) {
  await q(`INSERT INTO tg_users (tg_id, username, first_name, phone) VALUES ($1, $2, $3, $4)
           ON CONFLICT (tg_id) DO UPDATE SET
             username = CASE WHEN EXCLUDED.username = '' THEN tg_users.username ELSE EXCLUDED.username END,
             first_name = CASE WHEN EXCLUDED.first_name = '' THEN tg_users.first_name ELSE EXCLUDED.first_name END,
             phone = COALESCE(EXCLUDED.phone, tg_users.phone),
             updated_at = now()`, [String(tgId), username, firstName, phone]);
}
/** Foydalanuvchining Telegram'dan tasdiqlangan raqami (bo'lmasa null) */
async function getTgPhone(tgId) {
  const rows = await q('SELECT phone FROM tg_users WHERE tg_id=$1', [String(tgId)]);
  return (rows[0] && rows[0].phone) || null;
}
async function getSellerByTelegramId(tgId) {
  const rows = await q('SELECT id, shop_name, is_blocked FROM sellers WHERE telegram_id=$1', [String(tgId)]);
  return rows[0] || null;
}
module.exports = { getSession, setSession, deleteSession, getOffset, setOffset, upsertTgUser, getTgPhone, getSellerByTelegramId };
