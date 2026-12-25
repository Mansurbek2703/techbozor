-- Xaridor hududi: viloyat bilan birga tuman/shahar ham saqlanadi
ALTER TABLE tg_users ADD COLUMN IF NOT EXISTS district TEXT;
