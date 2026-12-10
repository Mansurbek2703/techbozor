/**
 * ⚡ IQTISODCHI TELEGRAM BOT & MINI APP CONTROLLER (v21.0)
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
  console.error('❌ [Iqtisodchi Bot] TELEGRAM_BOT_TOKEN .env faylida sozlanmagan. Bot ishga tushmaydi.');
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
  console.warn('⚠️ [Iqtisodchi Bot] ADMIN_TELEGRAM_IDS sozlanmagan — admin tugmalari hech kimga ko‘rinmaydi.');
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

const UZ_REGIONS = [
  'Toshkent shahri',
  'Toshkent viloyati',
  'Samarqand',
  'Farg‘ona',
  'Andijon',
  'Namangan',
  'Buxoro',
  'Xorazm',
  'Qashqadaryo',
  'Surxondaryo',
  'Jizzax',
  'Sirdaryo',
  'Navoiy',
  'Qoraqalpog‘iston'
];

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
    menu_button: { type: 'web_app', text: '🛍️ Iqtisodchi', web_app: { url: WEBAPP_URL } }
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
        text: '🛍️ Iqtisodchi',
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

  const session = await store.getSession(chatId);

  const isAdmin = ADMIN_TELEGRAM_IDS.includes(String(chatId));

  // 0. /admin komandasi — faqat ruxsat etilgan Admin ID lar uchun!
  if (text.startsWith('/admin')) {
    if (!isAdmin) {
      await sendTelegramApi('sendMessage', {
        chat_id: chatId,
        text: `⛔ <b>Kirish taqiqlangan!</b>\n\nAdmin panel faqat tizim administratorlari uchun mo‘ljallangan.`,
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
      `<b>«Iqtisodchi»</b> — O‘zbekiston onlayn do‘konlaridagi real narxlar, arzon muqobillar va intellektual xarid tizimining rasmiy botiga xush kelibsiz!\n\n` +
      `✨ <b>Imkoniyatlar:</b>\n` +
      `• Uzum, Texnomart, Olcha, Asaxiy va boshqa do‘konlardagi narxlarni taqqoslash\n` +
      `• Har bir tovar uchun eng arzon taklif so‘rash\n` +
      `• Texnik tasnif va modellarni yonma-yon solishtirish\n` +
      `• <b>Sotuvchilar uchun:</b> Bot orqali ro‘yxatdan o‘tib, mahsulotlaringizni sotish!\n\n` +
      (isAdmin ? `👑 <b>Admin rejimi faol (ID: ${chatId})</b> — quyidagi doimiy tugma orqali Admin Panelga kirishingiz mumkin:\n\n` : '') +
      `Quyidagi tugmalardan birini tanlang:`;

    const inlineKeyboard = [
      [{ text: '🛍️ Bozorga kirish (Mini App)', web_app: { url: WEBAPP_URL } }],
      [{ text: '👔 Sotuvchi sifatida ro‘yxatdan o‘tish', callback_data: 'reg_seller_start' }]
    ];
    if (isAdmin) {
      inlineKeyboard.push([{ text: '👑 Admin boshqaruv paneli', web_app: { url: makeAdminWebAppUrl(chatId) } }]);
    }

    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: welcomeText,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: inlineKeyboard }
    });

    // Adminlar uchun pastki menyuda doimiy turadigan tugma
    if (isAdmin) {
      await sendTelegramApi('sendMessage', {
        chat_id: chatId,
        text: '📌 Admin tezkor menyusi doimiy biriktirildi:',
        reply_markup: {
          keyboard: [
            [
              { text: '🛍️ Iqtisodchi Bozor', web_app: { url: WEBAPP_URL } },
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

  // 2. Registration Step 1: Owner Name
  if (session.step === 'AWAITING_NAME') {
    if (!text || text.length < 3) {
      await sendTelegramApi('sendMessage', {
        chat_id: chatId,
        text: '⚠️ Iltimos, haqiqiy ism va familiyangizni to‘liq yozing (Masalan: Alisher Valiyev):'
      });
      return;
    }
    session.ownerName = text.trim();
    session.step = 'AWAITING_SHOP';
    await store.setSession(chatId, session);

    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: `✅ Rahmat, <b>${esc(session.ownerName)}</b>!\n\n2️⃣ Endi <b>Do‘koningiz yoki brendingiz nomini</b> kiriting (Masalan: <i>SmartTex Tashkent</i>):`,
      parse_mode: 'HTML'
    });
    return;
  }

  // 3. Registration Step 2: Shop Name
  if (session.step === 'AWAITING_SHOP') {
    if (!text || text.length < 2) {
      await sendTelegramApi('sendMessage', {
        chat_id: chatId,
        text: '⚠️ Do‘kon nomini kiriting:'
      });
      return;
    }
    session.shopName = text.trim();
    session.step = 'AWAITING_PHONE';
    await store.setSession(chatId, session);

    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: `3️⃣ Telefon raqamingizni tasdiqlash uchun pastdagi katta <b>«📱 TELEFON RAQAMNI YUBORISH»</b> tugmasini bosing!\n\n<i>(Agar tugma ko‘rinmasa, yozish maydoni yonidagi to‘rtburchak 🎛️ tugmachani bosing)</i>`,
      parse_mode: 'HTML',
      reply_markup: {
        keyboard: [
          [{ text: '📱 TELEFON RAQAMNI YUBORISH', request_contact: true }]
        ],
        resize_keyboard: true,
        one_time_keyboard: false,
        is_persistent: true
      }
    });
    return;
  }

  // 4. Registration Step 3: Phone Number (FAQAT joriy Telegram raqami qabul qilinadi!)
  if (session.step === 'AWAITING_PHONE') {
    if (!contact || !contact.phone_number || String(contact.user_id) !== String(msg.from.id)) {
      await sendTelegramApi('sendMessage', {
        chat_id: chatId,
        text: '⚠️ <b>Xavfsizlik qoidasi:</b> Qo‘lda raqam yozish yoki boshqa raqam yuborish taqiqlanadi!\n\nFaqat o‘zingizning joriy Telegram raqamingizni pastdagi <b>«📱 Telegram raqamni ulash»</b> tugmasi orqali tasdiqlang:',
        parse_mode: 'HTML',
        reply_markup: {
          keyboard: [
            [{ text: '📱 Telegram raqamni ulash', request_contact: true }]
          ],
          resize_keyboard: true,
          one_time_keyboard: true
        }
      });
      return;
    }

    const phone = contact.phone_number.startsWith('+') ? contact.phone_number : `+${contact.phone_number}`;
    session.phone = phone;
    session.regions = [];
    session.step = 'AWAITING_REGION';
    await store.setSession(chatId, session);

    const regionButtons = [];
    for (let i = 0; i < UZ_REGIONS.length; i += 2) {
      const row = [{ text: `📍 ${UZ_REGIONS[i]}`, callback_data: `reg_reg_${i}` }];
      if (i + 1 < UZ_REGIONS.length) {
        row.push({ text: `📍 ${UZ_REGIONS[i + 1]}`, callback_data: `reg_reg_${i + 1}` });
      }
      regionButtons.push(row);
    }

    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: `✅ Joriy Telegram raqamingiz tasdiqlandi: <b>${session.phone}</b>`,
      parse_mode: 'HTML',
      reply_markup: { remove_keyboard: true }
    });

    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: '4️⃣ Xizmat ko‘rsata oladigan viloyatlaringizni tanlang (bir nechta tanlashingiz mumkin):',
      reply_markup: { inline_keyboard: regionButtons }
    });
    return;
  }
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
        text: `ℹ️ Siz allaqachon <b>${esc(existing.shop_name)}</b> do‘koni bilan ro‘yxatdan o‘tgansiz.`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '📦 Sotuvchi kabineti', web_app: { url: `${WEBAPP_URL}/seller/dashboard` } }]] }
      });
      return;
    }
    session = { step: 'AWAITING_NAME' };
    await store.setSession(chatId, session);

    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: `📋 <b>Iqtisodchi Platformasida Sotuvchi sifatida ro‘yxatdan o‘tish</b>\n\n` +
            `1️⃣ Iltimos, to‘liq <b>ism va familiyangizni</b> kiriting:`,
      parse_mode: 'HTML'
    });
    return;
  }

  if (data.startsWith('reg_reg_')) {
    const idx = parseInt(data.replace('reg_reg_', ''), 10);
    const chosenRegion = UZ_REGIONS[idx];
    if (!chosenRegion) return;

    if (!Array.isArray(session.regions)) session.regions = [];
    if (session.regions.includes(chosenRegion)) {
      session.regions = session.regions.filter(r => r !== chosenRegion);
    } else {
      session.regions.push(chosenRegion);
    }
    await store.setSession(chatId, session);

    const regionButtons = [];
    for (let i = 0; i < UZ_REGIONS.length; i += 2) {
      const r1 = UZ_REGIONS[i];
      const row = [{ text: `${session.regions.includes(r1) ? '✅' : '📍'} ${r1}`, callback_data: `reg_reg_${i}` }];
      if (i + 1 < UZ_REGIONS.length) {
        const r2 = UZ_REGIONS[i + 1];
        row.push({ text: `${session.regions.includes(r2) ? '✅' : '📍'} ${r2}`, callback_data: `reg_reg_${i + 1}` });
      }
      regionButtons.push(row);
    }
    if (session.regions.length > 0) {
      regionButtons.push([{ text: `➡️ Davom etish (${session.regions.length} ta viloyat)`, callback_data: 'reg_regions_done' }]);
    }

    await sendTelegramApi('editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: regionButtons }
    });
    return;
  }

  if (data === 'reg_regions_done') {
    if (!Array.isArray(session.regions) || session.regions.length === 0) {
      session.regions = ['Toshkent shahri'];
    }
    session.step = 'AWAITING_DELIVERY';
    await store.setSession(chatId, session);

    const confirmText = 
      `5️⃣ <b>Uygacha yetkazib berish sharti:</b>\n\n` +
      `Tanlangan hududlar: <b>${session.regions.join(', ')}</b>\n\n` +
      `Tizimdan ro‘yxatdan o‘tgan har bir sotuvchi mijoz buyurtmalarini ko‘rsatilgan viloyatlar bo‘ylab <b>UYGACHA YETKAZIB BERISH</b> hamda sifat/kafolatni ta’minlash majburiyatini oladi.\n\nUshbu shartlarni qabul qilasizmi?`;

    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: confirmText,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '✅ Ha, shartlarni qabul qilaman (Uygacha yetkazish)', callback_data: 'reg_confirm_final' }],
          [{ text: '❌ Bekor qilish', callback_data: 'reg_cancel' }]
        ]
      }
    });
    return;
  }

  if (data === 'reg_cancel') {
    await store.deleteSession(chatId);
    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: '❌ Ro‘yxatdan o‘tish bekor qilindi. Istalgan vaqtda qayta boshlashingiz mumkin.'
    });
    return;
  }

  if (data === 'reg_confirm_final') {
    session.deliveryAgreed = true;
    const created = await store.createTelegramSeller({
      telegramId: cb.from.id,
      telegramUsername: cb.from.username || '',
      shopName: session.shopName || 'Do‘kon',
      ownerName: session.ownerName || cb.from.first_name || 'Sotuvchi',
      phone: session.phone || '',
      regions: Array.isArray(session.regions) && session.regions.length > 0 ? session.regions : ['Toshkent shahri'],
      categories: ['tv', 'fridge', 'washing', 'ac', 'phone', 'laptop'],
    });
    await store.deleteSession(chatId);
    if (!created) {
      await sendTelegramApi('sendMessage', { chat_id: chatId, text: 'ℹ️ Bu Telegram akkaunt allaqachon sotuvchi sifatida ro‘yxatdan o‘tgan.' });
      return;
    }
    const newSeller = { id: created.id, shopName: created.shop_name, ownerName: created.owner_name, phone: created.phone, regions: created.regions };

    const successMsg = 
      `🎉 <b>TABRIKLAYMIZ! RO‘YXATDAN O‘TDINGIZ!</b>\n\n` +
      `Do‘koningiz nomi: <b>${esc(newSeller.shopName)}</b>\n` +
      `Mas’ul shaxs: <b>${esc(newSeller.ownerName)}</b>\n` +
      `Tasdiqlangan Telegram raqam: <b>${newSeller.phone}</b>\n` +
      `Xizmat hududlari: <b>${newSeller.regions.join(', ')}</b>\n` +
      `Yetkazib berish: <b>✅ Uygacha yetkazib berish (Tasdiqlangan)</b>\n` +
      `Sotuvchi ID: <code>${newSeller.id}</code>\n\n` +
      `Endi mahsulotlaringizni toifalar bo‘yicha xususiyatlari, rasmi va narxi bilan yuklab qo‘yishingiz mumkin:`;

    await sendTelegramApi('sendMessage', {
      chat_id: chatId,
      text: successMsg,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '➕ Mahsulotlar qo‘shish / Boshqarish', web_app: { url: `${WEBAPP_URL}/seller/products` } }],
          [{ text: '📦 Sotuvchi Kabinetiga Kirish', web_app: { url: `${WEBAPP_URL}/seller/dashboard` } }],
          [{ text: '🛍️ Umumiy Bozorga Kirish', web_app: { url: WEBAPP_URL } }]
        ]
      }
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

console.log('🚀 [Iqtisodchi Bot] Initializing @arzonoling_bot...');
runMigrations()
  .then(() => setupBotMenu())
  .then(() => {
    console.log('⚡ [Iqtisodchi Bot] Long-polling loop started...');
    pollUpdates();
  })
  .catch((e) => {
    console.error('❌ [Iqtisodchi Bot] Ishga tushmadi:', e.message);
    process.exit(1);
  });
