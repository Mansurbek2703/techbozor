-- Texnik parametrlar ombori: har model uchun bir marta topiladi va saqlanadi (AI har safar qayta chaqirilmaydi)
-- status: 'page' — do'kon sahifasidan avtomatik o'qilgan (filtrlar uchun), 'full' — to'liq tekshirilgan,
--         'working' — hozir qidirilmoqda (ikki jarayon bir vaqtda bir ishni qilmasligi uchun)
CREATE TABLE IF NOT EXISTS product_specs (
  product_key  TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  brand        TEXT NOT NULL DEFAULT '',
  model        TEXT NOT NULL DEFAULT '',
  specs        JSONB NOT NULL DEFAULT '[]'::jsonb,
  sources      JSONB NOT NULL DEFAULT '[]'::jsonb,
  status       TEXT NOT NULL DEFAULT 'page',
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
