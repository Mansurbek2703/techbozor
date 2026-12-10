-- Iqtisodchi: boshlang'ich PostgreSQL sxemasi
CREATE TABLE IF NOT EXISTS categories (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  icon_name    TEXT NOT NULL DEFAULT 'Package',
  description  TEXT NOT NULL DEFAULT '',
  filters      JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tg_users (
  tg_id        TEXT PRIMARY KEY,
  phone        TEXT,
  region       TEXT,
  username     TEXT NOT NULL DEFAULT '',
  first_name   TEXT NOT NULL DEFAULT '',
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sellers (
  id                 TEXT PRIMARY KEY,
  telegram_id        TEXT UNIQUE,
  telegram_username  TEXT NOT NULL DEFAULT '',
  login              TEXT NOT NULL,
  password_hash      TEXT,
  shop_name          TEXT NOT NULL,
  owner_name         TEXT NOT NULL DEFAULT '',
  phone              TEXT NOT NULL DEFAULT '',
  seller_type        TEXT NOT NULL DEFAULT 'business',
  regions            TEXT[] NOT NULL DEFAULT '{}',
  categories         TEXT[] NOT NULL DEFAULT '{}',
  delivery_agreed    BOOLEAN NOT NULL DEFAULT false,
  is_verified        BOOLEAN NOT NULL DEFAULT true,
  is_blocked         BOOLEAN NOT NULL DEFAULT false,
  rating             NUMERIC(3,2) NOT NULL DEFAULT 5.0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sellers_login_lower_uq ON sellers (lower(login));

CREATE TABLE IF NOT EXISTS seller_products (
  id                 TEXT PRIMARY KEY,
  seller_id          TEXT NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  category           TEXT NOT NULL DEFAULT 'other',
  category_name      TEXT,
  name               TEXT NOT NULL,
  brand              TEXT NOT NULL DEFAULT '',
  model              TEXT NOT NULL DEFAULT '',
  price              BIGINT NOT NULL CHECK (price > 0),
  condition          TEXT NOT NULL DEFAULT 'new',
  specifications     JSONB NOT NULL DEFAULT '{}'::jsonb,
  custom_attributes  JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_url          TEXT NOT NULL DEFAULT '',
  region             TEXT NOT NULL DEFAULT 'Toshkent shahri',
  in_stock           BOOLEAN NOT NULL DEFAULT true,
  warranty           TEXT NOT NULL DEFAULT '',
  delivery           TEXT NOT NULL DEFAULT '',
  description        TEXT NOT NULL DEFAULT '',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS seller_products_seller_idx ON seller_products (seller_id);

CREATE TABLE IF NOT EXISTS requests (
  id                    TEXT PRIMARY KEY,
  buyer_name            TEXT NOT NULL DEFAULT '',
  buyer_phone           TEXT NOT NULL DEFAULT '',
  category              TEXT NOT NULL DEFAULT 'other',
  description           TEXT NOT NULL DEFAULT '',
  budget                BIGINT NOT NULL DEFAULT 0,
  region                TEXT NOT NULL DEFAULT 'Toshkent shahri',
  district              TEXT NOT NULL DEFAULT '',
  specifications        JSONB NOT NULL DEFAULT '{}'::jsonb,
  duration_days         INTEGER NOT NULL DEFAULT 7,
  status                TEXT NOT NULL DEFAULT 'active',
  sms_consent           BOOLEAN NOT NULL DEFAULT true,
  telegram_user_id      TEXT,
  telegram_username     TEXT,
  product_title         TEXT,
  current_price         TEXT,
  current_store         TEXT,
  product_url           TEXT,
  admin_offer_note      TEXT,
  assigned_seller_id    TEXT REFERENCES sellers(id) ON DELETE SET NULL,
  assigned_seller_name  TEXT,
  ai_extracted          JSONB,
  extra                 JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at            TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS requests_created_idx ON requests (created_at DESC);
CREATE INDEX IF NOT EXISTS requests_assigned_idx ON requests (assigned_seller_id);
CREATE INDEX IF NOT EXISTS requests_tg_user_idx ON requests (telegram_user_id);

CREATE TABLE IF NOT EXISTS offers (
  id                TEXT PRIMARY KEY,
  request_id        TEXT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  seller_id         TEXT NOT NULL,
  seller_name       TEXT NOT NULL DEFAULT '',
  seller_shop_name  TEXT NOT NULL DEFAULT '',
  seller_phone      TEXT NOT NULL DEFAULT '',
  seller_region     TEXT NOT NULL DEFAULT '',
  product_name      TEXT NOT NULL,
  brand             TEXT NOT NULL DEFAULT '',
  model             TEXT NOT NULL DEFAULT '',
  price             BIGINT NOT NULL DEFAULT 0,
  condition         TEXT NOT NULL DEFAULT 'new',
  description       TEXT NOT NULL DEFAULT '',
  image_url         TEXT,
  status            TEXT NOT NULL DEFAULT 'sent',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS offers_request_idx ON offers (request_id);

CREATE TABLE IF NOT EXISTS sms_logs (
  id                  TEXT PRIMARY KEY,
  recipient_phone     TEXT NOT NULL DEFAULT '',
  recipient_type      TEXT NOT NULL DEFAULT 'buyer',
  recipient_name      TEXT NOT NULL DEFAULT '',
  message             TEXT NOT NULL DEFAULT '',
  status              TEXT NOT NULL DEFAULT 'sent',
  cost_som            INTEGER NOT NULL DEFAULT 0,
  related_request_id  TEXT,
  related_offer_id    TEXT,
  sent_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_stats (
  key    TEXT PRIMARY KEY,
  value  BIGINT NOT NULL DEFAULT 0
);
INSERT INTO admin_stats (key, value) VALUES ('totalAiQueries', 0), ('totalSmsSpentSoM', 0)
  ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS admin_chat_ids (
  chat_id  TEXT PRIMARY KEY
);

-- Har bir qidiruv natijasidagi narx: grafik faqat shu real nuqtalardan chiziladi
CREATE TABLE IF NOT EXISTS price_history (
  id           BIGSERIAL PRIMARY KEY,
  product_key  TEXT NOT NULL,
  title        TEXT NOT NULL,
  source       TEXT NOT NULL,
  price        BIGINT NOT NULL CHECK (price > 0),
  url          TEXT,
  region       TEXT,
  observed_on  DATE NOT NULL DEFAULT CURRENT_DATE,
  observed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_key, source, observed_on)
);
CREATE INDEX IF NOT EXISTS price_history_key_idx ON price_history (product_key, observed_at);

-- Bot holati: sessiyalar va getUpdates offset jarayon qayta ishga tushganda yo'qolmasin
CREATE TABLE IF NOT EXISTS bot_sessions (
  chat_id     TEXT PRIMARY KEY,
  data        JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bot_state (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
