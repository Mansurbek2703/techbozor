/**
 * ⚡ ARZON OLING TELEGRAM BOT & MINI APP CONTROLLER (v21.0)
 * Bot: @arzonoling_bot
 * WebApp URL: https://savdo.mcode.uz
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');

// .env.local / .env fayllarini yuklash (tashqi kutubxonasiz). Mavjud muhit o'zgaruvchilari ustun turadi.
function loadEnvFiles() {
  for (const name of ['.env.local', '.env']) {
    const file = path.join(__dirname, name);
    if (!fs.existsSync(file)) continue;
    for (const rawLine of fs.readFileSync(file, 'utf-8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (!process.env[key] && value) process.env[key] = value;
    }
  }
}
loadEnvFiles();

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
if (!BOT_TOKEN) {
  console.error('❌ [Arzon oling Bot] TELEGRAM_BOT_TOKEN .env faylida sozlanmagan. Bot ishga tushmaydi.');
  process.exit(1);
}
const WEBAPP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://savdo.mcode.uz').trim().replace(/\/+$/, '');
const store = require('./db/bot-store');
const { runMigrations } = require('./db');

/** Telegram HTML parse_mode uchun foydalanuvchi matnini xavfsizlash */
function esc(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
const ADMIN_TELEGRAM_IDS = (process.env.ADMIN_TELEGRAM_IDS || process.env.ADMIN_TELEGRAM_ID || '')
  .split(',')
  .map((s) => s.trim())
  .filter((s) => /^\d+$/.test(s));
if (ADMIN_TELEGRAM_IDS.length === 0) {
  console.warn('⚠️ [Arzon oling Bot] ADMIN_TELEGRAM_IDS sozlanmagan — admin tugmalari hech kimga ko‘rinmaydi.');
}

function makeAdminWebAppUrl(chatId) {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = `${chatId}.${exp}`;
  const sig = crypto.createHmac('sha256', BOT_TOKEN).update(payload).digest('hex');
  return `${WEBAPP_URL}/admin?tgAuth=${encodeURIComponent(`${payload}.${sig}`)}`;
}


function sendTelegramApi(method, payload) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const options = {
      hostname: 'api.telegram.org',
      port: 443,
      path: `/bot${BOT_TOKEN}/${method}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          resolve({ ok: false, error: e.message });
        }
      });
    });

    req.on('error', (e) => reject(e));
    req.write(data);
    req.end();
  });
}


/**
 * Har chat uchun menyu tugmasini alohida o'rnatish. Standart (hamma uchun) tugma BotFather'da
 * begona manzilga o'zgartirilgan holat aniqlangan (2026-12-01) — chat darajasidagi sozlama undan ustun turadi.
 */
const menuButtonSet = new Set();
function ensureChatMenuButton(chatId) {
  if (menuButtonSet.has(chatId)) return;
  menuButtonSet.add(chatId);
  sendTelegramApi('setChatMenuButton', {
    chat_id: chatId,
    menu_button: { type: 'web_app', text: '🛍️ Arzon oling', web_app: { url: WEBAPP_URL } }
  }).then((res) => {
    if (!res || !res.ok) { menuButtonSet.delete(chatId); console.error('[Bot] chat menyu tugmasi o‘rnatilmadi:', chatId, res && res.description); }
  }).catch(() => menuButtonSet.delete(chatId));
}

async function checkDefaultMenuButton() {
  try {
    const res = await sendTelegramApi('getChatMenuButton', {});
    const url = res && res.result && res.result.web_app && res.result.web_app.url;
    if (url && !url.startsWith(WEBAPP_URL)) {
      console.error(`⚠️ [Bot] OGOHLANTIRISH: standart menyu tugmasi begona manzilga ko‘rsatmoqda: ${url} — BotFather'da tuzating!`);
    }
  } catch {}
}

async function setupBotMenu() {
  try {
    const res = await sendTelegramApi('setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: '🛍️ Arzon oling',
        web_app: { url: WEBAPP_URL }
      }
    });
    if (res && res.ok) console.log('[Bot] Menu tugmasi sozlandi:', WEBAPP_URL);
    else console.error('[Bot] Menu tugmasi sozlanmadi:', (res && res.description) || res);
    await checkDefaultMenuButton();
  } catch (e) {
    console.error('[Bot] Failed to set menu button:', e);
  }
}

async function handleMessage(msg) {
  const chatId = msg.chat.id;
  ensureChatMenuButton(chatId);
  const text = msg.text || '';
  const contact = msg.contact;

  if (contact) {
    await handleContact(msg);
    return;
  }

  const session = await store.getSession(chatId);

  const isAdmin = ADMIN_TELEGRAM_IDS.includes(String(chatId));

  // 0. /admin komandasi — faqat ruxsat etilgan Admin ID lar uchun!
  // "/start admin" — admin panel sahifasi yoki guruhdagi xabar tugmasidan kelgan deep-link
  if (text.startsWith('/admin') || /^\/start(@\w+)?\s+admin\b/.test(text)) {
    if (!isAdmin) {
      await sendTelegramApi('sendMessage', {
        chat_id: chatId,
        text:
          `⛔ <b>Kirish taqiqlangan!</b>\n\nAdmin panel faqat tizim administratorlari uchun mo‘ljallangan.\n\n` +
          `Sizning Telegram ID: <code>${chatId}</code>\nAdmin bo‘lishingiz kerak bo‘lsa, shu raqamni tizim egasiga yuboring — u serverdagi adminlar ro‘yxatiga (ADMIN_TELEGRAM_IDS) qo‘shadi.`,
        parse_mode: 'HTML'
      });
      return;
    }

    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: `👑 <b>Xush kelibsiz, Admin (ID: ${chatId})!</b>\n\nBarcha xaridor talablari avtomatik ravishda sizga shu botga yuboriladi. Quyidagi tugma orqali Admin Panelni oching:`,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: '👑 Admin Panelni ochish', web_app: { url: makeAdminWebAppUrl(chatId) } }]]
      }
    });
    return;
  }

  // 1. /start command
  if (text.startsWith('/start')) {
    await store.setSession(chatId, { step: 'IDLE' });
    // Foydalanuvchi Telegram ID sini saqlash
    try {
      await store.upsertTgUser({ tgId: chatId, username: msg.from?.username || '', firstName: msg.from?.first_name || '' });
    } catch (e) {
      console.error('[bot] tg_users yozilmadi:', e.message);
    }

    const welcomeText = 
      `👋 <b>Assalomu alaykum, ${esc(msg.from.first_name || 'Hurmatli mijoz')}!</b>\n\n` +
      `<b>«Arzon oling»</b> — O‘zbekiston onlayn do‘konlaridagi narxlarni solishtiring va undan ham arzonroq taklif oling!\n\n` +
      `✨ <b>Imkoniyatlar:</b>\n` +
      `• Uzum, Texnomart, Olcha, Asaxiy va boshqa do‘konlardagi narxlarni taqqoslash\n` +
      `• Har bir tovar uchun eng arzon taklif so‘rash\n` +
      `• Texnik tasnif va modellarni yonma-yon solishtirish\n` +
      `• <b>Sotuvchilar uchun:</b> ro‘yxatdan o‘ting — sizga mos xaridor talablari shu botga keladi!\n\n` +
      (isAdmin ? `👑 <b>Admin rejimi faol (ID: ${chatId})</b> — quyidagi doimiy tugma orqali Admin Panelga kirishingiz mumkin:\n\n` : '') +
      `Quyidagi tugmalardan birini tanlang:`;

    const inlineKeyboard = [
      [{ text: '🛍️ Bozorga kirish (Mini App)', web_app: { url: WEBAPP_URL } }],
      [{ text: '📋 So‘rovlarim', web_app: { url: `${WEBAPP_URL}/my-requests` } }],
      [{ text: '👔 Sotuvchi sifatida ro‘yxatdan o‘tish', callback_data: 'reg_seller_start' }]
    ];
    if (isAdmin) {
      inlineKeyboard.push([{ text: '👑 Admin boshqaruv paneli', web_app: { url: makeAdminWebAppUrl(chatId) } }]);
    }

    // Salomlashuv logo bilan yuboriladi; rasm yuklanmasa oddiy matn bilan
    const withLogo = await sendTelegramApi('sendPhoto', {
      chat_id: chatId,
      photo: `${WEBAPP_URL}/logo-square.jpg`,
      caption: welcomeText,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: inlineKeyboard }
    }).catch(() => null);
    if (!withLogo || !withLogo.ok) {
      await sendTelegramApi('sendMessage', {
        chat_id: chatId,
        text: welcomeText,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: inlineKeyboard }
      });
    }

    // Adminlar uchun pastki menyuda doimiy turadigan tugma
    if (isAdmin) {
      await sendTelegramApi('sendMessage', {
        chat_id: chatId,
        text: '📌 Admin tezkor menyusi doimiy biriktirildi:',
        reply_markup: {
          keyboard: [
            [
              { text: '🛍️ Arzon oling', web_app: { url: WEBAPP_URL } },
              { text: '👑 Admin Panel', web_app: { url: makeAdminWebAppUrl(chatId) } }
            ]
          ],
          resize_keyboard: true,
          is_persistent: true
        }
      });
    }
    return;
  }

  // 2. Sotuvchi ro'yxati: faqat o'z Telegram raqami (request_contact) qabul qilinadi
  if (session.step === 'AWAITING_PHONE' && !contact) {
    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: '⚠️ Raqamni qo‘lda yozish mumkin emas. Pastdagi <b>«📱 Telegram raqamimni yuborish»</b> tugmasini bosing:',
      parse_mode: 'HTML',
      reply_markup: { keyboard: [[{ text: '📱 Telegram raqamimni yuborish', request_contact: true }]], resize_keyboard: true, is_persistent: true },
    });
    return;
  }
}

/**
 * Kontakt kelganda (bot tugmasi yoki Mini App dagi requestContact orqali): faqat foydalanuvchining
 * O'Z raqami saqlanadi. Shu raqam talab va sotuvchi ro'yxatida avtomatik ishlatiladi.
 */
async function handleContact(msg) {
  const chatId = msg.chat.id;
  const contact = msg.contact;
  if (!contact || !msg.from || String(contact.user_id) !== String(msg.from.id)) {
    await sendTelegramApi('sendMessage', { chat_id: chatId, text: '⚠️ Faqat o‘zingizning Telegram raqamingiz qabul qilinadi.' });
    return;
  }
  const digits = String(contact.phone_number || '').replace(/\D/g, '');
  const phone = `+${digits}`;
  try {
    await store.upsertTgUser({ tgId: msg.from.id, username: msg.from.username || '', firstName: msg.from.first_name || '', phone });
  } catch (e) {
    console.error('[bot] telefon saqlanmadi:', e.message);
  }
  const session = await store.getSession(chatId);
  if (session.step === 'AWAITING_PHONE') {
    await store.deleteSession(chatId);
    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: `✅ Raqamingiz tasdiqlandi: <b>${esc(phone)}</b>`,
      parse_mode: 'HTML',
      reply_markup: { remove_keyboard: true },
    });
    await sendSellerRegisterButton(chatId);
  }
}

async function sendSellerRegisterButton(chatId) {
  await sendTelegramApi('sendMessage', {
    chat_id: chatId,
    text:
      `📋 <b>Sotuvchi sifatida ro‘yxatdan o‘tish</b>\n\n` +
      `Bir daqiqalik forma: korxona nomi yoki ismingiz, ishlaydigan viloyat/tumanlaringiz va qanday talablarni qabul qilishingiz.\n\n` +
      `Tovar qo‘shish shart emas — sizga mos xaridor talablari shu botga keladi.`,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: '📝 Ro‘yxatdan o‘tishni boshlash', web_app: { url: `${WEBAPP_URL}/seller/register` } }]] },
  });
}

async function handleCallback(cb) {
  const chatId = cb.message.chat.id;
  const messageId = cb.message.message_id;
  const data = cb.data;

  // Acknowledge callback
  await sendTelegramApi('answerCallbackQuery', { callback_query_id: cb.id });

  let session = await store.getSession(chatId);

  ensureChatMenuButton(chatId);

  if (data === 'reg_seller_start') {
    const existing = await store.getSellerByTelegramId(cb.from.id);
    if (existing) {
      await sendTelegramApi('sendMessage', {
        chat_id: chatId,
        text: `ℹ️ Siz allaqachon <b>${esc(existing.shop_name)}</b> nomi bilan ro‘yxatdan o‘tgansiz.`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '📦 Sotuvchi kabineti', web_app: { url: `${WEBAPP_URL}/seller/dashboard` } }]] }
      });
      return;
    }
    const phone = await store.getTgPhone(cb.from.id);
    if (phone) {
      await sendSellerRegisterButton(chatId);
      return;
    }
    await store.setSession(chatId, { step: 'AWAITING_PHONE' });
    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: `1️⃣ Avval telefon raqamingizni tasdiqlang: pastdagi <b>«📱 Telegram raqamimni yuborish»</b> tugmasini bosing.\n\n<i>Raqam qo‘lda yozilmaydi — faqat shu Telegram akkaunt raqami olinadi.</i>`,
      parse_mode: 'HTML',
      reply_markup: { keyboard: [[{ text: '📱 Telegram raqamimni yuborish', request_contact: true }]], resize_keyboard: true, is_persistent: true }
    });
    return;
  }
}

// Long polling loop — offset bazada saqlanadi
let lastUpdateId = 0;

async function pollUpdates() {
  lastUpdateId = await store.getOffset().catch(() => 0);
  while (true) {
    try {
      const res = await sendTelegramApi('getUpdates', {
        offset: lastUpdateId + 1,
        timeout: 20
      });

      if (res && res.ok && Array.isArray(res.result)) {
        for (const update of res.result) {
          lastUpdateId = update.update_id;
          await store.setOffset(lastUpdateId).catch((e) => console.error('[bot] offset saqlanmadi:', e.message));
          if (update.message) {
            await handleMessage(update.message).catch(console.error);
          } else if (update.callback_query) {
            await handleCallback(update.callback_query).catch(console.error);
          }
        }
      }
    } catch (err) {
      console.error('[Bot polling error]:', err.message);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
}

/**
 * Davriy ishlar: har 5 daqiqada ilovaning ichki /api/cron/tick manzili chaqiriladi
 * (taklifsiz qolgan talablar haqida adminga xabar, bitimdan keyin xaridorga "Tovarni oldingizmi?" so'rovi).
 * Kalit bot tokenidan hisoblanadi va faqat shu serverning o'zida ishlatiladi.
 */
const INTERNAL_APP_URL = (process.env.INTERNAL_APP_URL || `http://127.0.0.1:${process.env.IQ_PORT || process.env.PORT || 3000}`).replace(/\/+$/, '');
function startCronTicker() {
  const key = crypto.createHmac('sha256', 'arzon-oling-cron-v1').update(BOT_TOKEN).digest('hex');
  const tick = async () => {
    try {
      const res = await fetch(`${INTERNAL_APP_URL}/api/cron/tick`, {
        method: 'POST',
        headers: { 'x-cron-key': key },
        signal: AbortSignal.timeout(30000),
      });
      const j = await res.json().catch(() => null);
      if (j && (j.unanswered || j.followups)) console.log('[cron]', JSON.stringify({ unanswered: j.unanswered, followups: j.followups }));
    } catch (e) {
      console.warn('[cron] tick bajarilmadi:', e.message);
    }
  };
  setTimeout(tick, 60 * 1000);
  setInterval(tick, 5 * 60 * 1000);
}

console.log('🚀 [Arzon oling Bot] Initializing @arzonoling_bot...');
runMigrations()
  .then(() => setupBotMenu())
  .then(() => {
    console.log('⚡ [Arzon oling Bot] Long-polling loop started...');
    startCronTicker();
    pollUpdates();
  })
  .catch((e) => {
    console.error('❌ [Arzon oling Bot] Ishga tushmadi:', e.message);
    process.exit(1);
  });
