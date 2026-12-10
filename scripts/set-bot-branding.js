/**
 * Bir martalik: bot nomi, tavsifi va profil rasmini (logo) o'rnatadi.
 * Ishlatish: node scripts/set-bot-branding.js
 * Token .env dan olinadi va hech qayerga chiqarilmaydi.
 */
require('./load-env')();
const fs = require('fs');
const path = require('path');

const TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim().replace(/^["']|["']$/g, '');
if (!TOKEN) { console.error('TELEGRAM_BOT_TOKEN sozlanmagan'); process.exit(1); }
const api = (method) => `https://api.telegram.org/bot${TOKEN}/${method}`;

async function call(method, body) {
  const res = await fetch(api(method), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ ok: false, description: 'javob o‘qilmadi' }));
  console.log(`${method}: ${json.ok ? 'OK' : 'XATO — ' + json.description}`);
  return json;
}

(async () => {
  await call('setMyName', { name: 'Arzon oling' });
  await call('setMyShortDescription', { short_description: 'O‘zbekiston do‘konlaridagi narxlarni solishtiring va yanada arzonroq taklif oling.' });
  await call('setMyDescription', {
    description: '«Arzon oling» — maishiy texnika va elektronika narxlarini O‘zbekiston do‘konlari bo‘yicha solishtiradi. Mahsulotni toping, «Yanada arzonroq olish» tugmasini bosing va sotuvchilardan 14 soat ichida taklif oling.',
  });

  const file = path.join(__dirname, '..', 'public', 'logo-square.jpg');
  const form = new FormData();
  form.append('photo', JSON.stringify({ type: 'static', photo: 'attach://logo' }));
  form.append('logo', new Blob([fs.readFileSync(file)], { type: 'image/jpeg' }), 'logo.jpg');
  const res = await fetch(api('setMyProfilePhoto'), { method: 'POST', body: form });
  const json = await res.json().catch(() => ({ ok: false, description: 'javob o‘qilmadi' }));
  console.log(`setMyProfilePhoto: ${json.ok ? 'OK' : 'XATO — ' + json.description}`);
  if (!json.ok) console.log('Profil rasmi API orqali o‘rnatilmadi: @BotFather → /setuserpic orqali public/logo-square.jpg faylini yuklang.');
})().catch((e) => { console.error('Xato:', e.message); process.exit(1); });
