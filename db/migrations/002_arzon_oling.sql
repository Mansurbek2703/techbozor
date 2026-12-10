-- Arzon oling: sotuvchi yo'nalishlari, tumanlar, shartlarga rozilik, taklifni kod bilan tasdiqlash

-- Sotuvchi: tumanlar ("Viloyat|Tuman"), yo'nalishlar (specialties) va shartlarga rozilik vaqti
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS districts TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS specialties TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;

-- Talab: amal qilish muddati soatlarda (endi 14 soat)
ALTER TABLE requests ADD COLUMN IF NOT EXISTS duration_hours INTEGER;

-- Taklif: Telegram orqali yuborilgan kod bilan tasdiqlash.
-- status: 'pending' (kod kutilmoqda) -> 'sent' (xaridorga ko'rindi) -> 'accepted' / 'rejected'
ALTER TABLE offers ADD COLUMN IF NOT EXISTS confirm_code_hash TEXT;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS confirm_expires_at TIMESTAMPTZ;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS confirm_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS offers_seller_idx ON offers (seller_id);

-- Mavjud sotuvchilarni eski toifalaridan yo'nalishlarga o'tkazish
UPDATE sellers SET specialties = ARRAY(
  SELECT 'cat:' || CASE c WHEN 'stove' THEN 'gas_stove' ELSE c END
    FROM unnest(categories) AS c
   WHERE c IN ('tv','fridge','washing','ac','vacuum','stove','microwave')
) WHERE cardinality(specialties) = 0;
