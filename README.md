# Arzon oling 🛍️⚡

**@arzonoling_bot** (Telegram Mini App) va **savdo.mcode.uz** — O‘zbekiston onlayn do‘konlaridagi narxlarni solishtiradigan va xaridorga **undan ham arzonroq** taklif topib beradigan platforma.

## Qanday ishlaydi

### Xaridor
1. Mahsulotni qidiradi — natijalar faqat **O‘zbekiston** do‘konlaridan (Uzum, Texnomart, MediaPark, BeeMarket, Elmakon, Idea, Olcha, Asaxiy va boshqalar).
2. Har bir mahsulot yonida:
   - **«Yanada arzonroq olish»** — sotuvchilarga talab yuboradi;
   - **do‘kon nomi** — bosilsa shu mahsulotning do‘kondagi sahifasi ochiladi;
   - **«Parametrlar»** — to‘liq texnik parametrlar (AI orqali ishlab chiqaruvchining rasmiy saytidan);
   - **«Solishtirish»** — tanlangan modellarni xususiyatlari bo‘yicha yonma-yon jadvalda solishtirish;
   - **«N ta do‘konda»** — bir xil model turli do‘konlarda bo‘lsa, narxlarini yonma-yon ko‘rish.
3. Talab yuborishda: **viloyat → tuman** tanlanadi, telefon raqami **faqat Telegram akkauntdan** olinadi (qo‘lda yozib bo‘lmaydi).
4. **«So‘rovlarim»** (bosh sahifa va botdagi tugma) — yuborilgan talablar, holati va kelgan takliflar soni.
5. Talab **14 soat** amal qiladi. Sotuvchi takliflari botga keladi; xaridor **«Qabul qilish»**ni bosgandagina sotuvchiga uning raqami ko‘rinadi.

### Sotuvchi
1. Botda «Sotuvchi sifatida ro‘yxatdan o‘tish» → Telegram raqamini ulash → Mini App forma:
   - korxona nomi **yoki** ism (bitta maydon);
   - viloyatlar (**«Hammasini belgilash»** bor) va ixtiyoriy tumanlar;
   - qabul qilinadigan talab yo‘nalishlari: **177 ta tayyor variant**, texnika guruhlariga bo‘lingan (yirik maishiy, iqlim, oshxona, uy, elektronika), so‘ng brend va brend+toifa; + o‘zi qo‘shadigan variant;
   - platforma shartlariga rozilik (javobgarlik sotuvchida).
2. Sotuvchi **tovar qo‘shmaydi**. Unga faqat hududi va yo‘nalishiga **mos** talablar keladi (masalan, faqat gaz plita tanlagan sotuvchiga televizor talabi bormaydi).
3. Taklif yuborishda Telegram botga **6 xonali kod** keladi — kod kiritilmaguncha taklif xaridorga ko‘rinmaydi.

### Admin
`/admin` — talablar, sotuvchilar (bloklash), takliflar va statistika. Kirish faqat `ADMIN_TELEGRAM_IDS` dagi Telegram akkauntlar uchun.

Panel faqat bot ichida (Mini App) ochiladi: botdagi «Admin Panel» tugmasi, `/admin` buyrug‘i yoki yangi talab haqidagi xabar ostidagi «Taklif yuborish» tugmasi. Oddiy havola (`savdo.mcode.uz/admin`) Telegram imzosisiz ochiladi va botga yo‘naltiradi. Yangi admin qo‘shish: uning Telegram ID sini (botga `/admin` yozsa ko‘rsatiladi) serverdagi `ADMIN_TELEGRAM_IDS` ga qo‘shib, `iq-web` va `iq-bot` ni qayta ishga tushiring.

Admin taklifi oddiy sotuvchi taklifi kabi ishlaydi: talab ochiq qoladi, xaridor «Qabul qilaman» bossagina bitim tuziladi va adminga xaridor raqami bilan xabar keladi.

## Texnologiyalar
- Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS
- PostgreSQL (`db/migrations/*.sql`, `npm run db:migrate`)
- Telegram bot: `telegram_bot.js` (long polling, holat bazada)
- AI: **Anthropic Claude** asosiy (`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, standart `claude-opus-5-5`), OpenAI va Gemini — zaxira
- Qidiruv: to‘g‘ridan-to‘g‘ri do‘kon parserlari + SerpAPI (faqat `.uz` do‘konlar)
- PM2 + `deploy_vm.py` (uzilishsiz deploy, avtomatik rollback)

## Bozor bazasi (katalog)
Qidiruv jonli do‘kon natijalariga qo‘shimcha ravishda oldindan yig‘ilgan bazadan ham foydalanadi (`catalog_models`, `catalog_offers`): ko‘proq variant, keng so‘rovda brend / o‘lcham / byudjet bo‘yicha aniqlashtirish, "5 mln gacha" kabi byudjetli so‘rovlar.

Bazani yig‘ish (ilova ishlab turgan serverda):
```bash
node scripts/collect-catalog.js --hours 2 --budget 40   # 2 soat, AI xarajati 40 USD dan oshmaydi
node scripts/collect-catalog.js --status                # sarf, navbat va bazadagi sonlar
node scripts/collect-catalog.js --stop
```
- **AI (Claude web qidiruvi):** har toifadagi brendlar, har brendning modellari, xususiyatlari va do‘konlardagi narxlari. Sarf har chaqiruvdan keyin hisoblanadi; byudjet tugasa AI vazifalari to‘xtaydi.
- **Do‘kon parserlari (bepul):** topilgan har model va brend bo‘yicha Olcha, Asaxiy, Glotr, Alif va MaxProfit'dan haqiqiy takliflar.
- AI ko‘rgan narxlar «AI topdi · narxni do‘konda tekshiring» belgisi bilan, 21 kundan eski narxlar qidiruvda ko‘rsatilmaydi. Bazani yangilab turish uchun yig‘ishni vaqti-vaqti bilan qayta ishga tushiring.

## Ishga tushirish
```bash
npm install
cp .env.example .env   # qiymatlarni to‘ldiring (.env.local ham xuddi shunday)
npm run db:migrate
npm run dev            # http://localhost:3000
node telegram_bot.js   # bot
```

## Tekshiruvlar
```bash
npm run typecheck
npm run test:core
npm run build
```
