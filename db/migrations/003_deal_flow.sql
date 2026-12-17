-- Arzon oling: taklif shartlari, bitim (qabul qilingan taklif), savdo tasdig'i, baho, rad javobi, yetkazish manzili

-- Taklif: aniq shartlar (kafolat, yetkazish, muddatli to'lov) va sotuvchining "aynan shu model" tasdig'i
ALTER TABLE offers ADD COLUMN IF NOT EXISTS warranty_months INTEGER;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS delivery_days INTEGER;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS delivery_price BIGINT;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS installment_months INTEGER;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS installment_monthly BIGINT;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS exact_model BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS cancelled_by TEXT;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

-- Talab: bitim (xaridor taklifni qabul qilgan payt), savdo tasdig'i, baho, manzil
-- status: 'active' -> 'accepted' (taklif tanlandi, boshqa sotuvchilarga sariq) -> 'fulfilled' (savdo tasdiqlandi)
ALTER TABLE requests ADD COLUMN IF NOT EXISTS accepted_offer_id TEXT;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS deal_code TEXT;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS deal_code_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS deal_confirmed_at TIMESTAMPTZ;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS deal_confirmed_by TEXT;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS buyer_rating INTEGER;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS buyer_price_kept BOOLEAN;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS buyer_review TEXT;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS followup_sent_at TIMESTAMPTZ;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS admin_alert_sent_at TIMESTAMPTZ;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS delivery_address TEXT;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS delivery_lat DOUBLE PRECISION;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS delivery_lng DOUBLE PRECISION;
CREATE INDEX IF NOT EXISTS requests_status_idx ON requests (status);

-- Qaysi talab qaysi sotuvchiga yuborilgani va sotuvchining "menda yo'q" javobi (javob berish hisobi shu jadvaldan)
CREATE TABLE IF NOT EXISTS request_sellers (
  request_id   TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  seller_id    TEXT NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  notified_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  declined_at  TIMESTAMPTZ,
  PRIMARY KEY (request_id, seller_id)
);
CREATE INDEX IF NOT EXISTS request_sellers_seller_idx ON request_sellers (seller_id);

-- Sotuvchi: admin tasdig'i vaqti. Yangi sotuvchi tekshirilmagan holda boshlaydi; mavjudlari o'zgarmaydi.
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE sellers ALTER COLUMN is_verified SET DEFAULT false;
