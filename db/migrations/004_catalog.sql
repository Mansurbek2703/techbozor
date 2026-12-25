-- Arzon oling: bozor bazasi (katalog). AI yig'uvchi (Claude web qidiruvi) va do'kon parserlari to'ldiradi,
-- qidiruv shu bazadan qo'shimcha takliflar va aniqlashtirish variantlarini oladi.

-- Model: bitta brendning bitta modeli (masalan Samsung UE55DU7100)
CREATE TABLE IF NOT EXISTS catalog_models (
  id            BIGSERIAL PRIMARY KEY,
  category_key  TEXT NOT NULL,
  brand         TEXT NOT NULL,
  model         TEXT NOT NULL,
  brand_norm    TEXT NOT NULL,
  model_norm    TEXT NOT NULL,
  title         TEXT NOT NULL DEFAULT '',
  specs         JSONB NOT NULL DEFAULT '{}'::jsonb,
  price_min     BIGINT,
  price_max     BIGINT,
  offers_count  INTEGER NOT NULL DEFAULT 0,
  source        TEXT NOT NULL DEFAULT 'ai',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (category_key, brand_norm, model_norm)
);
CREATE INDEX IF NOT EXISTS catalog_models_cat_idx ON catalog_models (category_key, brand_norm);

-- Taklif: aniq do'kondagi aniq narx. url_key = do'kon + manzil (manzil bo'lmasa sarlavha) — takror yozilmaydi.
CREATE TABLE IF NOT EXISTS catalog_offers (
  id            BIGSERIAL PRIMARY KEY,
  model_id      BIGINT REFERENCES catalog_models(id) ON DELETE SET NULL,
  category_key  TEXT NOT NULL,
  brand         TEXT NOT NULL DEFAULT '',
  title         TEXT NOT NULL,
  store         TEXT NOT NULL,
  price         BIGINT NOT NULL CHECK (price > 0),
  url           TEXT NOT NULL DEFAULT '',
  image         TEXT NOT NULL DEFAULT '',
  provider      TEXT NOT NULL DEFAULT '',
  -- true: narxni AI web qidiruvida ko'rgan (do'kon sahifasidan to'g'ridan-to'g'ri o'qilmagan)
  ai_found      BOOLEAN NOT NULL DEFAULT false,
  url_key       TEXT NOT NULL,
  search_text   TEXT NOT NULL,
  first_seen    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (url_key)
);
CREATE INDEX IF NOT EXISTS catalog_offers_cat_idx ON catalog_offers (category_key, last_seen DESC);
CREATE INDEX IF NOT EXISTS catalog_offers_model_idx ON catalog_offers (model_id);

-- Yig'ish navbati: 'brands' (toifadagi brendlar), 'models' (brend modellari va narxlari, AI), 'prices' (do'kon parserlari)
CREATE TABLE IF NOT EXISTS catalog_tasks (
  id            BIGSERIAL PRIMARY KEY,
  kind          TEXT NOT NULL,
  category_key  TEXT NOT NULL,
  brand         TEXT NOT NULL DEFAULT '',
  query         TEXT NOT NULL DEFAULT '',
  model_id      BIGINT,
  priority      INTEGER NOT NULL DEFAULT 100,
  status        TEXT NOT NULL DEFAULT 'pending',
  attempts      INTEGER NOT NULL DEFAULT 0,
  result        JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at    TIMESTAMPTZ,
  finished_at   TIMESTAMPTZ,
  UNIQUE (kind, category_key, brand, query)
);
CREATE INDEX IF NOT EXISTS catalog_tasks_pending_idx ON catalog_tasks (status, kind, priority, id);

-- Yig'ish seansi: muddat va xarajat chegarasi. Sarf har AI chaqiruvidan keyin shu yerda jamlanadi.
CREATE TABLE IF NOT EXISTS catalog_runs (
  id             BIGSERIAL PRIMARY KEY,
  status         TEXT NOT NULL DEFAULT 'running',
  model          TEXT NOT NULL DEFAULT '',
  budget_usd     NUMERIC(10,2) NOT NULL DEFAULT 0,
  spent_usd      NUMERIC(12,4) NOT NULL DEFAULT 0,
  input_tokens   BIGINT NOT NULL DEFAULT 0,
  output_tokens  BIGINT NOT NULL DEFAULT 0,
  web_searches   INTEGER NOT NULL DEFAULT 0,
  ai_calls       INTEGER NOT NULL DEFAULT 0,
  started_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deadline_at    TIMESTAMPTZ NOT NULL,
  finished_at    TIMESTAMPTZ,
  note           TEXT
);
