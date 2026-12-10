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
4. Talab **14 soat** amal qiladi. Sotuvchi takliflari botga keladi; xaridor **«Qabul qilish»**ni bosgandagina sotuvchiga uning raqami ko‘rinadi.

### Sotuvchi
1. Botda «Sotuvchi sifatida ro‘yxatdan o‘tish» → Telegram raqamini ulash → Mini App forma:
   - korxona nomi **yoki** ism (bitta maydon);
   - viloyatlar (**«Hammasini belgilash»** bor) va ixtiyoriy tumanlar;
   - qabul qilinadigan talab yo‘nalishlari: **113 ta tayyor variant** (toifa, brend, brend+toifa) + o‘zi qo‘shadigan variant;
   - platforma shartlariga rozilik (javobgarlik sotuvchida).
2. Sotuvchi **tovar qo‘shmaydi**. Unga faqat hududi va yo‘nalishiga **mos** talablar keladi (masalan, faqat gaz plita tanlagan sotuvchiga televizor talabi bormaydi).
3. Taklif yuborishda Telegram botga **6 xonali kod** keladi — kod kiritilmaguncha taklif xaridorga ko‘rinmaydi.

### Admin
`/admin` — talablar, sotuvchilar (bloklash), takliflar va statistika. Kirish faqat `ADMIN_TELEGRAM_IDS` dagi Telegram akkauntlar uchun.

## Texnologiyalar
- Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS
- PostgreSQL (`db/migrations/*.sql`, `npm run db:migrate`)
- Telegram bot: `telegram_bot.js` (long polling, holat bazada)
- AI: **Anthropic Claude** asosiy (`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, standart `claude-opus-5-5`), OpenAI va Gemini — zaxira
- Qidiruv: to‘g‘ridan-to‘g‘ri do‘kon parserlari + SerpAPI (faqat `.uz` do‘konlar)
- PM2 + `deploy_vm.py` (uzilishsiz deploy, avtomatik rollback)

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
