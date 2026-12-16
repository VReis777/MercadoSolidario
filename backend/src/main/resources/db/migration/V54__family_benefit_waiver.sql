-- Marca "abre mão do benefício": família sai da disputa de contemplação no ciclo.
ALTER TABLE families ADD COLUMN IF NOT EXISTS waives_benefit BOOLEAN DEFAULT FALSE;
ALTER TABLE families ADD COLUMN IF NOT EXISTS waives_benefit_note VARCHAR(500);
ALTER TABLE families ADD COLUMN IF NOT EXISTS waives_benefit_at TIMESTAMP;
