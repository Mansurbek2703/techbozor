# Iqtisodchi (TechBozor / @arzonoling_bot) — Loyiha Qo‘llanmasi

Ushbu hujjat **Iqtisodchi** loyihasining g‘oyaviy mag‘zini, arxitekturasini, barcha foydalanuvchi oqimlarini (workflow) hamda hozirgi texnik kamchiliklari va navbatdagi ustuvor vazifalarni tushuntiradi.

---

## 1. Loyihaning Asosiy Mag‘zi (Core Idea)

**Iqtisodchi** (`@arzonoling_bot` / `https://savdo.mcode.uz`) — bu **O‘zbekiston, MDH va Global bozorlardagi tovarlar narxini solishtiruvchi, AI maslahatchi va "yanada arzonroq topib berish" (reverse-marketplace / lead-brokerage) tizimiga ega Telegram Mini App + Web platforma**.

Oddiy e-commerce do‘kondan farqi shundaki, platforma 3 tomonni bog‘laydi:
1. **Xaridor (Buyer):** Mahsulot qidiradi, turli do‘konlardagi narxlarni bir joyda solishtiradi, AI maslahatchidan tavsiya oladi. Agar mavjud narx qimmat tuyulsa, **"Yanada arzonroq olish ⚡"** tugmasi orqali talab qoldiradi (24 soat ichida javob olish sharti bilan).
2. **Sotuvchi (Seller):** Telegram bot orqali qat’iy tekshiruvdan (Telegram raqamini `request_contact` orqali tasdiqlash + viloyatlar + **uygacha yetkazib berish** majburiyati) o‘tib ro‘yxatdan o‘tadi, o‘z mahsulotlarini yuklaydi. Xaridor qidirganda sotuvchining mos mahsulotlari ham natijalarda ko‘rinadi.
3. **Admin (Broker / Operator):** Faqat ruxsat etilgan Telegram ID lar (`7937766765`, `1202082857`) kira oladigan yopiq boshqaruv markazi. Xaridorlardan kelgan arzonroq narx talablarini ko‘radi, to‘g‘ridan-to‘g‘ri xaridorga bot orqali taklif yuboradi yoki talabni mos **sotuvchiga biriktirib (assign)** yuboradi.

---

## 2. Texnologik Stek va Joylashtirish (Stack & Deployment)

- **Framework:** Next.js `^14.2.15` (App Router), React `^18.3.1`, TypeScript `^5.6.3`
- **Styling:** Tailwind CSS `^3.4.14`, `lucide-react`
- **Telegram Bot:** Node.js (`telegram_bot.js`, `getUpdates` long polling)
- **Ma’lumotlar bazasi:** Hozircha bitta lokal JSON fayl — `data/techbozor_db.json` (`src/lib/storage.ts` va `telegram_bot.js` tomonidan o‘qiladi/yoziladi)
- **AI va Qidiruv API lari (`.env`):**
  - `OPENAI_API_KEY` (`gpt-4o-mini` — semantik query expansion, `responses` API `web_search_preview`, AI chat)
  - `GEMINI_API_KEYS` / `GEMINI_API_KEY` (AI chat zaxira modeli)
  - `SERPAPI_API_KEY` (Google Search fallback — kamida 10 ta natija va 3+ do‘kon chiqishi uchun)
  - `TELEGRAM_BOT_TOKEN` / `ADMIN_TELEGRAM_ID`
- **Production muhiti:**
  - Domen: `https://savdo.mcode.uz`
  - Server: `boss@192.168.1.37` (deploy skripti: `deploy_vm.py`)
  - PM2 jarayonlari: `techbozor` (Next.js server) va `arzonoling-bot` (`telegram_bot.js`)

---

## 3. Loyiha Tuzilishi (Key Files)

| Fayl / Papka | Vazifasi |
| :--- | :--- |
| `src/app/page.tsx` | Asosiy Mini App / Web interfeysi: viloyat tanlash, qidiruv, natijalar, mahsulot tahlili, "Yanada arzonroq olish" modali, AI chat paneli |
| `src/lib/serpapi.ts` | Ko‘p do‘konli qidiruv dvigateli: `MaxProfit`, `Olcha`, `Asaxiy`, `LocalSellerDb` + `SerpAPI` fallback, `ALLOWED_DOMAINS` (40 ta platforma: 16 UZ, 10 MDH, 14 Global), `byStore` round-robin aralashtirish, 15 daqiqalik xotira keshi |
| `src/lib/ecommerce-agent.ts` | AI semantik tushunish (`understandSearchQueryWithAI`), `mustExclude` filtri va ko‘p bosqichli AI maslahatchi pipeline (`runEcommerceAgentPipeline`) |
| `src/app/api/ai/chat/route.ts` | AI Chat endpoint (`OpenAI Responses API + web_search_preview`, `chat/completions` va Gemini fallback) |
| `src/lib/storage.ts` | `data/techbozor_db.json` bilan ishlovchi CRUD funksiyalar (`sellers`, `sellerProducts`, `requests`, `categories`, `smsLogs`, `tgUsers`) |
| `src/lib/admin-auth.ts` | Admin autentifikatsiyasi: Telegram WebApp `initData` HMAC-SHA256 tekshiruvi va bot imzolagan `tgAuth` token tekshiruvi |
| `src/app/admin/page.tsx` | Admin Panel UI (KPI, Xaridor Talablari, Sotuvchilar, Toifalar, SMS loglar) |
| `src/app/api/requests/route.ts` | Xaridor talabini yaratish (`POST` — ochiq, 24 soat bildirishnomasi bilan), o‘qish/o‘chirish (`GET`/`DELETE` — faqat Admin) |
| `src/app/api/admin/*` | `auth`, `stats`, `sellers`, `sms`, `send-offer` (xaridorga botdan taklif yuborish), `assign-seller` (talabni sotuvchiga biriktirish) |
| `src/app/api/user/contact/route.ts` | Foydalanuvchi telefon raqami va tanlangan viloyatini saqlash/o‘qish |
| `src/app/api/categories/route.ts` | Toifalar (`GET`, `POST`, `DELETE`) |
| `src/app/api/seller/auth/route.ts` | Sotuvchi avtorizatsiyasi (`telegram_login`, `login`, `register`) |
| `src/app/api/seller/products/route.ts` | Sotuvchi mahsulotlari CRUD |
| `src/app/seller/dashboard/page.tsx` | Sotuvchi kabineti |
| `src/app/seller/products/page.tsx` | Sotuvchi mahsulot qo‘shish/boshqarish sahifasi |
| `src/app/seller/login/page.tsx` | Sotuvchi login sahifasi |
| `telegram_bot.js` | `@arzonoling_bot`: `/start`, doimiy Admin tugmasi, sotuvchi ro‘yxatdan o‘tkazish FSM (`request_contact`, viloyatlar, yetkazib berish sharti) |

---

## 4. Tizim Workflow (Ishlash Jarayoni)

### A. Xaridor Oqimi (Qidiruv va AI Maslahat)
1. **Birinchi kirish va Viloyat:** Foydalanuvchi Mini App ga kirganda viloyatini tanlaydi (`localStorage` + `/api/user/contact` orqali saqlanadi). Yuqori paneldan istalgan vaqtda o‘zgartirish mumkin.
2. **Semantik Qidiruv:** Foydalanuvchi so‘rov yozganda (masalan, *"bosh kiyimi"*, *"qo'l soati"*), `understandSearchQueryWithAI` so‘rov ma’nosini, sinonimlarni va `mustExclude` (noto‘g‘ri tovarlarni chiqarib tashlash) qoidalarini aniqlaydi.
3. **Ko‘p Manbali Qidiruv (`searchLocalProducts`):**
   - Parallel ravishda `MaxProfit`, `Olcha`, `Asaxiy` va `LocalSellerDb` (mahalliy sotuvchilar bazasi, viloyat mosligi bo‘yicha) qidiriladi.
   - Agar natija 10 tadan kam yoki noyob do‘konlar soni 3 tadan kam bo‘lsa, `SerpAPI` fallback ishga tushadi.
   - Natijalar bitta do‘kon ustun bo‘lib qolmasligi uchun do‘konlar bo‘yicha navbatma-navbat (`round-robin`) aralashtiriladi.
4. **AI Maslahatchi:** Mahsulotlarni tanlashda yordam beradi; `web_search_preview` orqali O‘zbekiston va tashqi bozor (MDH/Global) bo‘yicha jonli ma’lumot olishi mumkin.

### B. "Yanada Arzonroq Olish ⚡" va Admin Oqimi
1. Xaridor mahsulotni tanlab **"Yanada arzonroq olish ⚡"** tugmasini bosadi.
2. Modalda ikki tanlov chiqadi: do‘kondan hozir olish yoki Admin/sotuvchilarga arzonroq narx bo‘yicha **talab yuborish**.
3. Talab yuborilganda (`POST /api/requests`):
   - Foydalanuvchining telefon raqami (avval saqlangan bo‘lsa avtomatik, bo‘lmasa Telegram `requestContact` orqali) va viloyati saqlanadi.
   - Xaridorga **24 soat ichida javob berilishi** haqida Telegram bildirishnoma boradi.
   - Adminlarga (`7937766765`, `1202082857`) Telegram botdan yangi talab haqida xabar keladi.
4. **Admin Panel (`/admin`):**
   - Admin botdagi doimiy `👑 Admin Panel` tugmasi orqali kiradi (`tgAuth` yoki Telegram `initData` bilan tasdiqlanadi).
   - Admin talabni ko‘rib: (a) xaridorga to‘g‘ridan-to‘g‘ri bot orqali taklif yuboradi (`/api/admin/send-offer`), yoki (b) talabni ro‘yxatdan o‘tgan sotuvchilardan biriga biriktiradi (`/api/admin/assign-seller`), shunda sotuvchiga bot orqali xabar ketadi.

### C. Sotuvchi Oqimi (`telegram_bot.js` + `/seller/*`)
1. Sotuvchi `@arzonoling_bot` da ro‘yxatdan o‘tishni boshlaydi:
   - Ism-familiya, do‘kon nomi kiritadi.
   - Telefon raqamini **faqat Telegram `request_contact` tugmasi orqali** tasdiqlaydi (`contact.user_id === msg.from.id` tekshiruvi bor — begona raqam kiritib bo‘lmaydi).
   - Xizmat ko‘rsatadigan viloyatlarni tanlaydi.
   - **"Uygacha yetkazib berish"** majburiyatini tasdiqlaydi.
2. Ro‘yxatdan o‘tgach, sotuvchi `data/techbozor_db.json` ga saqlanadi (`telegramId` bilan).
3. Botdagi WebApp tugmalari orqali `/seller/dashboard` yoki `/seller/products` ga kirganda `telegram_login` orqali avtomatik (login/parolsiz) kiradi va mahsulotlarini rasm, narx, xususiyatlari bilan yuklaydi.

---

## 5. Joriy Kamchiliklar va Texnik Qarz (Current Shortcomings)

Claude bilan keyingi bosqichda tuzatilishi kerak bo‘lgan asosiy muammolar:

1. **Ma’lumotlar bazasi JSON faylga tayanadi (`data/techbozor_db.json`):**
   - `src/lib/storage.ts` va `telegram_bot.js` sinxron `fs.readFileSync` / `fs.writeFileSync` ishlatadi. Bir vaqtda bir nechta so‘rov kelganda ma’lumot yozishda to‘qnashuv (race condition) va fayl buzilishi xavfi bor.
   - *Tavsiya:* PostgreSQL yoki SQLite (`better-sqlite3` / Prisma) ga o‘tkazish.

2. **Sotuvchi paneli va Admin o‘rtasidagi uzilishlar:**
   - **Toifalar sinxron emas:** `src/app/seller/dashboard/page.tsx` va `src/app/seller/products/page.tsx` da toifalar ro‘yxati (`AVAILABLE_CATEGORIES`) qattiq yozilgan (hardcoded) — Admin `/admin` da qo‘shgan yangi toifalarni `/api/categories` dan tortib olmaydi.
   - **Sotuvchi kabinetida talablar ko‘rinmaydi:** `src/app/seller/dashboard/page.tsx` ichida `fetch('/api/requests')` chaqiriladi, ammo `/api/requests` `GET` endi faqat Admin uchun ochiq (`403` qaytaradi). Natijada sotuvchi o‘ziga Admin biriktirgan talablarni web kabinetda ko‘ra olmaydi (faqat Telegram bot xabari orqali ko‘radi). Sotuvchi uchun alohida `/api/seller/requests` endpointi kerak.

3. **Xavfsizlik bo‘shliqlari (Auth & Secrets):**
   - `/api/categories` (`POST` va `DELETE`) hali `verifyAdminRequest` bilan himoyalanmagan — istalgan odam API ga so‘rov yuborib toifa qo‘shishi/o‘chirishi mumkin.
   - Sotuvchi `telegram_login` (`src/app/api/seller/auth/route.ts`) faqat raw `telegramId` / `?tgId=` qabul qiladi; Adminnikiga o‘xshab kriptografik Telegram `initData` HMAC tekshiruvi yo‘q.
   - Bot token va `ADMIN_TELEGRAM_IDS` bir nechta faylda kod ichida qattiq yozilgan (fallback sifatida); ularni to‘liq `.env` ga o‘tkazish va eski tokenni rotatsiya qilish kerak.

4. **Qidiruv va Scraping mo‘rtligi (`src/lib/serpapi.ts`):**
   - `searchMaxProfit` va `searchAsaxiyDirect` HTML ni regex bilan parse qiladi — sayt dizayni o‘zgarsa sinadi.
   - `Uzum Market`, `Wildberries`, `Ozon`, `Kaspi`, `Amazon`, `Temu` kabi yirik platformalar uchun to‘g‘ridan-to‘g‘ri API/parser yo‘q, ular faqat `SerpAPI` (`engine=google`) orqali qidiriladi (ko‘pincha aniq narx yoki rasm chiqmaydi).

5. **Narx dinamikasi va Xususiyatlar qisman sintetik:**
   - `src/app/page.tsx` da 30 kunlik narx tarixi (`chart_points`) agar manbadan kelmasa `minP * 0.95` / `1.05` bilan hisoblanadi (real tarixiy narxlar bazada yig‘ilmaydi).
   - Mahsulot xususiyatlari (`getProductSpecs`) ba’zi toifalar uchun shablon asosida ko‘rsatiladi.
   - Bosh sahifadagi katalog kartalaridagi mahsulot sonlari (`441 ta mahsulot` va h.k.) statik ko‘rsatkichlardir.

6. **Telegram Bot holati (State Management):**
   - `telegram_bot.js` ro‘yxatdan o‘tish jarayonini xotirada (`sessions = new Map()`) saqlaydi va `getUpdates` polling ishlatadi. PM2 qayta ishga tushsa, ro‘yxatdan o‘tayotgan sotuvchining jarayoni uzilib qoladi.

---

## 6. Claude uchun Tavsiya Etiladigan Ish Rejasi (Roadmap)

1. **Tezkor tuzatishlar (1-bosqich):**
   - `/api/categories` (`POST`, `DELETE`) ga `verifyAdminRequest` qo‘shish.
   - Sotuvchi UI ga `/api/categories` ni dinamik ulash.
   - `/api/seller/requests` yaratish (sotuvchiga faqat o‘ziga biriktirilgan yoki hududiga mos talablarni ko‘rsatish) va `seller/dashboard` ni shunga ulash.
   - `seller/auth` `telegram_login` ga `initData` HMAC tekshiruvi qo‘shish.
2. **Barqarorlik va Baza (2-bosqich):**
   - `data/techbozor_db.json` dan SQLite (`better-sqlite3`) yoki PostgreSQL ga o‘tish.
   - Kunlik narx tarixini (`price_history`) saqlovchi jadval va cron/worker qo‘shish.
3. **Bozor qamrovini kengaytirish (3-bosqich):**
   - `Uzum.uz`, `Wildberries`, `Ozon` kabi asosiy manbalar uchun to‘g‘ridan-to‘g‘ri narx va rasm olish integratsiyalarini kuchaytirish.
